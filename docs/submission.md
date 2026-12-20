# FrostShield Kisan · A winter outlook for potato growers

A grower in Ludhiana sees a cold forecast before evening fieldwork. Is frost possible, or has an agency issued a warning? FrostShield Kisan puts that distinction first. The [live pilot](https://demo.d3bdd5zol5ixd0.amplifyapp.com/) lets the grower inspect hourly conditions, listen in English, Hindi or Telugu, and open IMD’s district bulletins. A missing or expired notice stays visible as an information gap.

## What we built

AWS Amplify hosts the mobile interface. In Mumbai, API Gateway and Lambda retrieve hourly Open-Meteo data. DynamoDB kept the last valid response. An injected rate-limit test checked that a failed refresh preserved the original time and could not create another watch. CloudWatch logged the Lambda runs.

The advisory module checks district, crop and validity. Amazon Polly generated English and Hindi speech, and Sarvam generated Telugu speech. We verified private S3 playback with Polly and received a labelled test alert through Amazon SNS. The public simulation plays recordings and previews email without collecting addresses.

## Limits and next steps

The live site covers ten districts in five states and eight crops. Each district shares one forecast across crops. Only reviewed notices matching the selected district and crop can appear. Live weather and on-demand speech are enabled. Amazon SNS requires confirmation. The worker checks a manually reviewed catalogue every 15 minutes. The hosted simulation includes time-lapse playback and an offline card with trilingual recordings. A separate read-only client has been tested locally with real weather and an emulated cache. User testing, language review and regional validation remain. Independent frost watches are simulated. No claim is made about crop losses prevented.

OpenAI image generation supplied three illustrative farm scenes for the forecast time-lapse. OpenAI Codex assisted with research, implementation, testing, deployment and presentation. [Sources and attribution](research/sources.md) · [Architecture](architecture/pilot.svg) · [Verification](verification.md)
