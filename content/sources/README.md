# Ludhiana potato bulletin register

## Check on 19 December 2026 IST

The latest issues found were dated 18 December. These URLs rotate. Compare the date, district and crop row before relying on a new download.

| Source | What was checked | Decision |
| --- | --- | --- |
| [PAU / Gramin Krishi Mausam Sewa district issue](https://imdagrimet.gov.in/Services/DistrictBulletin.php?state=Punjab&district=Ludhiana&language=English) via the [IMD district index](https://mausam.imd.gov.in/responsive/agromet_adv_ser_district_current_en.php) | Page 1 lists fog. The brief frost message matches the sugarcane row on page 2. The potato row covers late-blight prevention. | No potato frost warning. The 08:30 IST cutoffs apply to weather forecasts and warnings. The crop advice has no explicit start or end time. |
| [IMD Chandigarh, Punjab 101/2026](https://mausam.imd.gov.in/chandigarh/mcdata/agromet_pun.pdf#page=4) | Page 4 names Ludhiana under AMFU Ludhiana. The sugarcane and potato rows agree with the district issue. | Keep the [catalogue entry](../advisories/ludhiana.json) unverified. No disease diagnosis or treatment instructions appear in the card. |

The English district PDF had SHA-256 digest `b768aef5bad65fffb92673c6387cc1a347991dc70a0df5840f75267e2faefd12`. The state PDF had digest `1371c4c61ae14f90f0daa88734ba66c73fd190ba7c41dc08f18b8ee69617e437`. These identify the copies checked, even after the links change.

## What the research supports

- [Punjab Agricultural University, page 6](https://pau.edu/content/sandesh/14.pdf#page=6) distinguishes surface frost from air temperature above the ground. [Bal et al. (2021)](https://link.springer.com/article/10.1007/s00704-021-03786-8) used multiple preceding days of observations at Ludhiana, including evaporation and sunshine. The pilot has a point forecast with different inputs. A low hourly air temperature alone cannot validate a potato frost watch. Only the labelled simulation supplies a watch.
- [Arora, Sharma and Singh (2014), pages 28–29](https://epubs.icar.org.in/ejournal/index.php/PotatoJ/article/download/41808/18553#page=13) describe regional differences and multi-day observations in late-blight forecasting. The 48-hour display cannot substitute for local disease surveillance. Only reviewed, official potato guidance can activate the disease notice.
- Before enabling a live watch, compare archived forecasts available at the scheduled decision time with independent local surface-frost observations. Hold out entire winters and report misses, false alarms and lead time to a local agricultural reviewer. Keep the official warning independent of that evaluation.

## Updating the catalogue

1. Check the [district bulletin](https://mausam.imd.gov.in/responsive/agromet_adv_ser_district_current_en.php) and Punjab issue together. Verify the named district, crop, hazard, issuer and page. A weather warning for fog or a frost mention under another crop cannot qualify.
2. Add a server-controlled entry for the matching hazard. Use a direct HTTPS source on `mausam.imd.gov.in` for the client link. Record a supporting district URL and review notes separately. Never accept a record or free-form advice from an API caller.
3. The hazard key selects the wording from the [three translations](../languages). Review `officialWarning` for frost and `lateBlightAdvisory` for potato late blight. Verify that each generic notice matches the evidence. Keep `reviewed` false until the source, issue time, validity and wording are confirmed. Leave unknown times null. Use ISO 8601 with seconds and an offset. Validity includes the start and excludes the end.
4. Remove superseded entries on withdrawal. Future publications cannot activate a notice. An incomplete replacement, a conflicting latest issue or ambiguous same-day chronology blocks older advice for that hazard only. Missing or mismatched rows yield unavailable. Unverified and expired rows carry no advice. Lack of a verified alert never implies field safety.
5. Run the advisory tests after each update. Get fluent-speaker review before any field use. The source check and tests do not establish translation or agronomic approval.
