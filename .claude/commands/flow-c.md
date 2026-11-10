---
description: Start Flow C (Product Build) in the product-factory runner
argument-hint: <input as JSON>
allowed-tools: Bash(npm run pf:*), Bash(test:*), Read
---
Start Flow C (Product Build) with the product-factory runner. The web UI uses the same runner.

1. If `flows/flow-c.yaml` does not exist, tell the user that Flow C is built in milestone M8 (see PLAN.md), and stop.
2. The run input is: $ARGUMENTS
   It must be JSON. If it is empty or not JSON, show the user `flows/flow-c.input.json` as the example if that file exists, ask for the input, and stop.
3. Run `npm run pf -- run flows/flow-c.yaml --input '<the JSON>' --detach`.
4. Report the run id and the web address that the command prints. Do not wait for the run, because it continues in its own process. The user makes gate decisions in the web UI (`npm run web`) or with `npm run pf -- approve`.
