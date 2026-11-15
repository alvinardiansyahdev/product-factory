import { getJson, HttpError, qs, type Http } from "./http.ts";
import type { SourceCandidate, TextSegment } from "./model.ts";

const API = "https://www.googleapis.com/youtube/v3";

type Snippet = { title: string; channelTitle: string; channelId?: string; publishedAt: string; description?: string };
export type VideoItem = {
  id: string;
  snippet: Snippet;
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  contentDetails?: { duration?: string };
};

const num = (s?: string) => (s === undefined ? undefined : Number(s));
const unescape = (s: string) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export function fromVideo(v: VideoItem, via: string): SourceCandidate {
  const metrics = Object.fromEntries(
    Object.entries({ views: num(v.statistics?.viewCount), likes: num(v.statistics?.likeCount), comments: num(v.statistics?.commentCount) }).filter(([, x]) => x !== undefined),
  );
  return {
    kind: "video",
    title: unescape(v.snippet.title),
    ids: { youtube: v.id, url: `https://www.youtube.com/watch?v=${v.id}` },
    authors: [v.snippet.channelTitle],
    year: Number(v.snippet.publishedAt.slice(0, 4)),
    venue: "YouTube",
    ...(v.snippet.description ? { abstract: unescape(v.snippet.description) } : {}),
    signals: {},
    metrics,
    found_via: via,
  };
}

// search.list costs 100 quota units of the 10,000 daily; videos.list costs 1.
export async function searchVideoItems(http: Http, query: string, o: { key: string; limit?: number }): Promise<VideoItem[]> {
  const search = await getJson<{ items: { id: { videoId?: string } }[] }>(
    http,
    `${API}/search?${qs({ part: "snippet", type: "video", q: query, maxResults: o.limit ?? 25, relevanceLanguage: "en", key: o.key })}`,
  );
  return youtubeVideos(http, search.items.flatMap((i) => i.id.videoId ?? []), o.key);
}

export async function searchYoutube(http: Http, query: string, o: { key: string; limit?: number }): Promise<SourceCandidate[]> {
  return (await searchVideoItems(http, query, o)).map((v) => fromVideo(v, `youtube:${query}`));
}

export type ChannelStats = { id: string; title: string; subscribers: number | null; videos: number | null; views: number | null };

// channels.list costs 1 unit. A channel may hide its subscriber count: that is null, not 0.
export async function youtubeChannels(http: Http, ids: readonly string[], key: string): Promise<ChannelStats[]> {
  const out: ChannelStats[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const r = await getJson<{ items?: { id: string; snippet: { title: string }; statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean; videoCount?: string; viewCount?: string } }[] }>(
      http,
      `${API}/channels?${qs({ part: "snippet,statistics", id: ids.slice(i, i + 50).join(","), key })}`,
    );
    for (const c of r.items ?? [])
      out.push({
        id: c.id,
        title: unescape(c.snippet.title),
        subscribers: c.statistics?.hiddenSubscriberCount ? null : (num(c.statistics?.subscriberCount) ?? null),
        videos: num(c.statistics?.videoCount) ?? null,
        views: num(c.statistics?.viewCount) ?? null,
      });
  }
  return out;
}

export async function youtubeVideos(http: Http, ids: readonly string[], key: string): Promise<VideoItem[]> {
  if (!ids.length) return [];
  const r = await getJson<{ items: VideoItem[] }>(http, `${API}/videos?${qs({ part: "snippet,statistics,contentDetails", id: ids.join(","), key })}`);
  return r.items;
}

export type Comment = { id: string; author: string; text: string; likes: number; published: string };

// Top-level comments, most relevant first. Returns [] when the owner turned comments off.
export async function youtubeComments(http: Http, videoId: string, o: { key: string; limit?: number }): Promise<Comment[]> {
  const out: Comment[] = [];
  let pageToken: string | undefined;
  const limit = o.limit ?? 100;
  try {
    while (out.length < limit) {
      type Thread = { id: string; snippet: { topLevelComment: { snippet: { authorDisplayName: string; textOriginal?: string; textDisplay: string; likeCount: number; publishedAt: string } } } };
      const r = await getJson<{ items: Thread[]; nextPageToken?: string }>(
        http,
        `${API}/commentThreads?${qs({ part: "snippet", videoId, order: "relevance", textFormat: "plainText", maxResults: Math.min(100, limit - out.length), pageToken, key: o.key })}`,
      );
      for (const t of r.items) {
        const s = t.snippet.topLevelComment.snippet;
        out.push({ id: t.id, author: s.authorDisplayName, text: s.textOriginal ?? s.textDisplay, likes: s.likeCount, published: s.publishedAt });
      }
      if (!r.nextPageToken) break;
      pageToken = r.nextPageToken;
    }
  } catch (e) {
    if (e instanceof HttpError && e.status === 403 && /commentsDisabled/.test(e.body)) return [];
    throw e;
  }
  return out;
}

// A video's comment thread is one community Source; each comment is a quotable segment.
export function commentsSource(video: SourceCandidate, comments: readonly Comment[]): { candidate: SourceCandidate; segments: TextSegment[] } {
  const url = `${video.ids.url}&lc=`;
  return {
    candidate: {
      kind: "community_post",
      title: `Comments on "${video.title}"`,
      ids: { url: `https://www.youtube.com/watch?v=${video.ids.youtube}#comments` },
      authors: [],
      ...(video.year ? { year: video.year } : {}),
      venue: "YouTube comments",
      signals: {},
      metrics: { comments: comments.length },
      found_via: `youtube-comments:${video.ids.youtube}`,
    },
    segments: comments.map((c) => ({ locator: `comment ${c.id} (${c.likes} likes) ${url}${c.id}`, text: c.text })),
  };
}
