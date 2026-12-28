# Sun sight reduction and plotting conventions

This document describes the first implemented reduction model. It is an engineering implementation note, not a substitute for a current Nautical Almanac or a validated navigation procedure.

## Inputs and sign conventions

- \`Hs\`: sextant altitude in decimal degrees, measured to the selected solar limb.
- \`indexCorrection\`: signed algebraic correction in degrees. Positive values are added to Hs.
- Height of eye: metres above sea level.
- Dip: negative correction, approximated by \`−1.76 × √(height in metres)\` arcminutes.
- USNO \`refr\`, \`sd\`, \`pa\`: decimal degrees, as specified by the USNO API.
- USNO refraction and parallax are used with their returned signs.
- Semidiameter is positive for lower limb, negative for upper limb, and zero for centre.

## Calculation

1. Apparent altitude: \`Ha = Hs + IC + Dip\`.
2. Selected-limb altitude correction: \`C = Refr + SD(selected limb) + PA\`.
3. Observed altitude: \`Ho = Ha + C\`.
4. Intercept: \`a = (Ho − Hc) × 60\` nautical miles.
5. Positive intercept is Toward (along Zn); negative intercept is Away (opposite Zn).

One minute of altitude is treated as one nautical mile of intercept.

## USNO assumptions and limitations

The USNO Celestial Navigation service states that its corrections assume sea-level observations, standard atmospheric refraction, and lower-limb observations for the Sun. The application adds a separate dip correction from the entered eye height. The upper- and centre-limb variants adjust only the semidiameter contribution; refraction and parallax remain the USNO values computed for the assumed position and time.

The USNO service expects UT1. The current UI requires a UT1 input and does not convert UTC to UT1. No pressure/temperature correction is modelled.

## Geographic plotting

The determinative point is calculated from the assumed position using a spherical direct-geodesic solution and the intercept distance:
- Toward: bearing Zn.
- Away: bearing Zn + 180°.

The LOP endpoints are calculated from the determinative point along bearings Zn − 90° and Zn + 90°. The current map-like drawing is schematic only; the reported geographic coordinates are the actual output of this spherical calculation. An ellipsoidal geodesic implementation and chart overlay integration remain future work.

## Validation status

Automated tests cover correction arithmetic, limb sign handling, dip, Toward/Away classification, cardinal geodesic movements and antimeridian wrapping. The intercept calculation is also checked against the published American Nautical Services / Pub. 249 worked example (Ho 63°17.5′, Hc 63°23.0′, Zn 119°, 5.5 NM Away): https://www.amnautical.com/blogs/the-mariners-blog/celestial-navigation-sight-reduction-pub-249.

This is one external worked-example check, not a complete independent validation of the USNO ephemeris or of every altitude-correction path. Before operational use, add further published Nautical Almanac examples with documented provenance and tolerances, and compare the USNO provider output against an independent ephemeris source.

This software is an early prototype and must not be used as the sole basis for navigation.