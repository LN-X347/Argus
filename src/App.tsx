<MapGL
          key="globe-map"
          ref={globeRef as never}
          initialViewState={initialView}
          onMove={e => {
            if (e.viewState && Number.isFinite(e.viewState.latitude) && Number.isFinite(e.viewState.longitude)) {
              trackView(e.viewState);
            }
          }}
          mapStyle={mapStyle}
          projection={{ type: 'globe' }}
          onClick={onMapClick}
          onMouseMove={onMapMouseMove}
          onMouseLeave={() => {
            hoveredIdxRef.current = -1;
            setHovered(null);
            if (coordRef.current) coordRef.current.textContent = '—';
          }}
          interactiveLayerIds={['camera-points']}
        >
          <Source id="cameras-source" type="geojson" data={camerasGeoJson}>
            <Layer
              id="camera-points"
              type="circle"
              paint={{
                // Zoom interpolate must be outermost with the live/static `case` nested
                // inside each stop — MapLibre allows only one zoom interpolate per
                // expression; the reverse nesting fails style validation silently.
                'circle-radius': [
                  'interpolate', ['linear'], ['zoom'],
                  2, ['case', GLOBE_IS_LIVE, 1.8, 1.0],
                  6, ['case', GLOBE_IS_LIVE, 3.4, 2.2],
                  10, ['case', GLOBE_IS_LIVE, 6, 4],
                  14, ['case', GLOBE_IS_LIVE, 8, 5.5]
                ],
                'circle-color': [
                  'case',
                  GLOBE_IS_LIVE,
                  '#00ff88',
                  '#00e5ff'
                ],
                'circle-opacity': [
                  'case',
                  GLOBE_IS_LIVE,
                  Math.min(1, nodeOpacity * 1.15),
                  nodeOpacity * 0.85
                ],
                'circle-pitch-alignment': 'map',
                'circle-pitch-scale': 'map'
              }}
            />
          </Source>
          {selectedCamera && (
            <Source id="selected-source" type="geojson" data={selectedGeoJson}>
              <Layer
                id="selected-highlight"
                type="circle"
                paint={{
                  'circle-radius': [
                    'interpolate', ['linear'], ['zoom'],
                    2, 12,
                    10, 20
                  ],
                  'circle-color': 'rgba(255, 60, 60, 0)',
                  'circle-stroke-width': 2,
                  'circle-stroke-color': '#ff3c3c',
                  'circle-opacity': 1,
                  'circle-pitch-alignment': 'map'
                }}
              />
            </Source>
          )}
          {hovered && (
            <Source id="hovered-source" type="geojson" data={hoveredGeoJson}>
              <Layer
                id="hover-highlight"
                type="circle"
                paint={{
                  'circle-radius': [
                    'interpolate', ['linear'], ['zoom'],
                    2, 2,
                    10, 6,
                    14, 8
                  ],
                  'circle-color': '#ffffff',
                  'circle-stroke-width': 1,
                  'circle-stroke-color': '#ffffff',
                  'circle-opacity': 1,
                  'circle-pitch-alignment': 'map'
                }}
              />
            </Source>
          )}
          {showBorders && (
            <Source id="borders" type="geojson" data="https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson">
              <Layer
                id="country-borders"
                type="line"
                paint={{
                  'line-color': '#ffab00',
                  'line-width': 2.5,
                  'line-opacity': 0.8
                }}
              />
            </Source>
          )}
        </MapGL>
