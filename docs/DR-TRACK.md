# Piecewise dead-reckoning track and LOP time transfer

## Purpose

Earlier celestial lines of position (LOPs) must be transferred to the epoch of the latest sight before they are combined into a fix. Azimute Polaris models this transfer from a dead-reckoning (DR) track through the water, rather than treating GPS-derived COG/SOG as the primary inputs.

## Per-leg inputs and conventions

Each DR leg contains:

- Start and end timestamps, entered in UT1 to match the observation timestamps used by the plotting session.
- True heading: direction of the vessel's bow, clockwise from true north, in degrees.
- Speed through water (STW): vessel speed relative to the water, in knots.
- Optional current set: direction **towards which the current flows**, clockwise from true north, in degrees.
- Optional current drift: current speed, in knots.

Current set and drift must either both be supplied or both be omitted. Omitted current is explicitly treated as zero. Negative speeds and headings outside [0°, 360°) are rejected.

Heading is not COG. STW is not SOG. The ground-velocity vector is derived by adding the through-water velocity vector and current vector:

```text
east = STW × sin(heading) + drift × sin(set)
north = STW × cos(heading) + drift × cos(set)
```

When current is omitted, the drift terms are zero. The resulting displacement over a leg is the east/north velocity vector multiplied by the leg duration in hours. COG/SOG can be derived from this vector but are not the primary inputs.

## Track coverage and transfer

For every earlier sight, the DR legs must cover the entire interval from that sight's timestamp to the latest sight timestamp. Gaps and overlaps are rejected; the application does not silently interpolate or assume that a previous heading/speed continued. A leg is clipped to the exact interval being transferred when its endpoints extend beyond that interval.

Each leg's displacement is applied geographically to the sight's assumed position, determinative point and both LOP endpoints using WGS84 direct geodesics. The transferred LOP's bearing and length are recalculated with the WGS84 inverse geodesic. The original stored sight geometry is not mutated and remains inspectable in the session.

The current vector is added to the vessel's through-water vector. No leeway correction is applied. The model assumes the entered heading is the direction of motion through the water; any leeway between bow heading and water track is outside this feature.

## Limitations

- This is a DR estimate, not a sensor-fused or GPS-verified track.
- Current is assumed constant within each leg.
- Heading and STW are assumed constant within each leg.
- No automatic current estimation, GPS/AIS ingestion or leeway estimation is performed.
- Transferred LOPs use a parallel geographic translation approximation; the original observation geometry is retained for audit.
- All bearings are true and all speeds are in knots.
