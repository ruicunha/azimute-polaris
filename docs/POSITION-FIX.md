# Multiple observations and estimated position

## Observation collection

A plotting session can retain multiple reduced Sun observations. Each stored sight preserves its original UT1 observation timestamp, Hs, Ho, Hc, Zn, intercept and geographic plotting geometry. Removing a sight removes its LOP from the map and causes the fix to be recalculated.

The assumed position is stored with each sight, so changing the entry form for a later observation does not rewrite previous observations.

## Common fix epoch and DR transfer

LOPs observed at different times cannot be intersected directly. The session uses the latest observation timestamp as its fix epoch.

For every earlier sight, the application advances the determinative point and both LOP endpoints along the entered course over ground (COG) and speed over ground (SOG). The displacement is:

`distance (NM) = SOG (knots) × elapsed time (hours)`

Each point is advanced using the WGS84 direct geodesic. This is a conventional parallel-LOP transfer approximation; it assumes the entered COG/SOG represents the vessel's track throughout the interval. It does not model changes in course/speed, current set and drift separately, or uncertainty in the DR track.

If observations have different timestamps and SOG is not provided, no common-time fix is calculated. COG is required when SOG is greater than zero. Observations sharing exactly the same UT1 timestamp do not require a transfer.

## LOP intersection

Two or more finite LOP segments are projected into a local tangent plane centred on the first observation's assumed position. The projection uses WGS84 inverse geodesics to obtain local east/north coordinates.

The estimated position is the least-squares solution to the normal equations for all line constraints. The result is converted back to geographic coordinates with the WGS84 direct geodesic.

The UI reports:
- Estimated latitude and longitude.
- Number of LOPs included.
- RMS cross-track residual.
- Maximum absolute cross-track residual.

A fix is not returned when there are fewer than two LOPs, the lines are too close to parallel, or the least-squares solution falls outside one or more finite LOP segments. The residual is a geometric consistency measure, not a statistical confidence interval or a complete uncertainty estimate.

## Limitations

- The current ephemeris provider supports the Sun only. Multiple Sun sights can be added, but practical celestial fixes normally use different celestial bodies and suitably separated azimuths.
- The DR transfer assumes constant COG/SOG between observations. A future increment should support a segmented DR track and uncertainty propagation.
- The local tangent-plane intersection is intended for a local sight plot, not widely separated or global geodesic intersections.
- The basemap remains a general-purpose reference map, not an official nautical chart.
- This is development software and must not be used as the sole basis for navigation.


## Fix quality and uncertainty (US #16)

The fix diagnostics include every pairwise acute LOP crossing angle and the condition number of the 2×2 least-squares normal matrix. A high condition number indicates that the geometry is poorly conditioned; the crossing angles make the angular spread visible rather than hiding it behind a single score.

When three or more LOPs are available, a residual-based one-standard-deviation uncertainty ellipse is estimated. The method assumes independent, zero-mean, equal-variance cross-track errors for the LOPs. The variance is estimated from the sum of squared cross-track residuals divided by the residual degrees of freedom (number of LOPs minus two). The covariance matrix is the inverse normal matrix multiplied by that variance. The ellipse axes are one standard deviation, not a 95% confidence region and not a guarantee of actual vessel-position error. With exactly two LOPs there are zero residual degrees of freedom, so the residual-based uncertainty is deliberately reported as unavailable.

For three or more LOPs, the chart may show the convex polygon formed by pairwise intersections that lie within the finite plotted LOP segments. This is a geometric cocked-hat region, not a probability region. If the finite segments do not form a closed polygon, no region is drawn.
