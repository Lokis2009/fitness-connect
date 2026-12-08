#!/usr/bin/env bash
# Runs a one-off Fargate task, waits for it to stop, prints its log and fails unless it exited 0.
# Usage: run-ecs-task.sh <cluster> <task-definition-family> <subnets,comma,separated> <security-group-id> <log-group>
# The container and the log stream prefix are named after the part of the family after the last dash
# (fc-dev-migrate -> migrate), as the CDK api stack defines them.
set -euo pipefail

if [ "$#" -ne 5 ]; then
  sed -n '2,4p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
fi

cluster="$1"
family="$2"
subnets="$3"
security_group="$4"
log_group="$5"
kind="${family##*-}"

echo "Running task $family on cluster $cluster"
run_output="$(aws ecs run-task \
  --cluster "$cluster" \
  --task-definition "$family" \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[$subnets],securityGroups=[$security_group],assignPublicIp=ENABLED}" \
  --output json)"

task_arn="$(jq -r '.tasks[0].taskArn // empty' <<<"$run_output")"
if [ -z "$task_arn" ]; then
  echo "The task did not start:" >&2
  jq '.failures' <<<"$run_output" >&2
  exit 1
fi
task_id="${task_arn##*/}"

aws ecs wait tasks-stopped --cluster "$cluster" --tasks "$task_arn"

description="$(aws ecs describe-tasks --cluster "$cluster" --tasks "$task_arn" --output json)"
exit_code="$(jq -r '.tasks[0].containers[0].exitCode // "none"' <<<"$description")"
stop_reason="$(jq -r '.tasks[0].stoppedReason // ""' <<<"$description")"

echo "--- log of $family ($task_id)"
aws logs get-log-events \
  --log-group-name "$log_group" \
  --log-stream-name "$kind/$kind/$task_id" \
  --query 'events[].message' --output text || echo "(no log available)"
echo "---"

if [ "$exit_code" != "0" ]; then
  echo "$family failed: exit code $exit_code. $stop_reason" >&2
  exit 1
fi
echo "$family finished successfully"
