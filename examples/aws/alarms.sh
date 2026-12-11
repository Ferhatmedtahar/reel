#!/usr/bin/env bash
# Three CloudWatch alarms for a Reel instance, sending to an SNS topic you already have.
#   AWS_REGION=eu-west-1 ./alarms.sh arn:aws:sns:eu-west-1:123456789012:ops-alerts i-0123456789abcdef0
set -euo pipefail
TOPIC="${1:?SNS topic ARN}"
INSTANCE="${2:?EC2 instance id}"
REGION="${AWS_REGION:?set AWS_REGION}"
common=(--region "$REGION" --alarm-actions "$TOPIC" --ok-actions "$TOPIC" --treat-missing-data breaching)

# The app is saturated: event-loop delay above 1 s for 5 minutes. Ingest then answers 429 (clients retry).
aws cloudwatch put-metric-alarm "${common[@]}" --alarm-name reel-overloaded \
  --namespace Reel --metric-name nodejs_eventloop_lag_p99_seconds --dimensions Name=job,Value=reel \
  --statistic Maximum --period 60 --evaluation-periods 5 --threshold 1 --comparison-operator GreaterThanThreshold

# Memory: Reel idles near 110 MB and stays under 250 MB at its measured capacity.
aws cloudwatch put-metric-alarm "${common[@]}" --alarm-name reel-memory-high \
  --namespace Reel --metric-name process_resident_memory_bytes --dimensions Name=job,Value=reel \
  --statistic Maximum --period 300 --evaluation-periods 2 --threshold 1000000000 --comparison-operator GreaterThanThreshold

# The instance itself is unhealthy (hardware, network, kernel).
aws cloudwatch put-metric-alarm "${common[@]}" --alarm-name reel-instance-status \
  --namespace AWS/EC2 --metric-name StatusCheckFailed --dimensions Name=InstanceId,Value="$INSTANCE" \
  --statistic Maximum --period 60 --evaluation-periods 2 --threshold 0 --comparison-operator GreaterThanThreshold

echo "Alarms created: reel-overloaded, reel-memory-high, reel-instance-status"
