# Third-party components

The required Commons UI and bounded icon-discovery subset comes from Randal Cox's Inator Commons implementation. Copies of its MIT license are under `vendor/commons-ui/` and `vendor/commons-discovery/`. `reports/commons-source.json` records source hashes for the embedded UI subset. The derived standalone HTML includes these components.

The dashboard loads Dygraphs 2.2.1 from jsDelivr; its project is at https://github.com/danvk/dygraphs and uses the MIT license. Browser runtime loading remains a network dependency in this release. The original standalone visualization wrapper includes additional pinned browser asset declarations; those are not claimed as Steward-owned code.

The lantern is project-owned artwork. No other project's private artwork, personal screenshots or account reports are included in the distribution. Runtime project icon discovery reads the local owner's canonical assets rather than publishing a central copy of them.
