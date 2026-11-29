import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import type { Point } from "../api/types";

/**
 * Map for Android, drawn the same way as the web (MapLibre GL + OpenFreeMap "bright" tiles) inside a
 * WebView: no Google Maps SDK, so no API key, no billing, and it also runs on phones without Google Play
 * services. iOS keeps react-native-maps (Apple Maps). The page and the app talk through postMessage:
 * the app pushes markers / line / camera moves, the page reports taps, marker drags and camera moves.
 */
const MAPLIBRE = "https://unpkg.com/maplibre-gl@5.24.1/dist";
const STYLE = "https://tiles.openfreemap.org/styles/bright";

export type WebMapMarker = { id: string; point: Point; color: string; draggable?: boolean; kind?: "pin" | "dot" };
export type WebMapHandle = { animateTo: (point: Point, zoom?: number) => void };

type Props = {
  center: Point;
  zoom?: number;
  markers?: WebMapMarker[];
  line?: Point[];
  lineColor?: string;
  /** Points the camera fits once they change (live delivery). */
  fit?: Point[];
  style?: StyleProp<ViewStyle>;
  onPress?: (point: Point) => void;
  onMarkerDragEnd?: (id: string, point: Point) => void;
  /** Camera settled (after a pan, zoom or animation); reports the centre. */
  onRegionChange?: (center: Point) => void;
  onPanStart?: () => void;
};

const html = (center: Point, zoom: number) => `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="${MAPLIBRE}/maplibre-gl.css">
<style>html,body,#m{margin:0;height:100%;background:#F3EFEA}.maplibregl-ctrl-attrib{font-size:9px}
.zx-dot{width:18px;height:18px;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35)}</style>
</head><body><div id="m"></div><script src="${MAPLIBRE}/maplibre-gl.js"></script><script>
(function(){
  var post=function(m){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(m))};
  if(!window.maplibregl){post({type:"error"});return;}
  var map=new maplibregl.Map({container:"m",style:"${STYLE}",center:[${center.longitude},${center.latitude}],zoom:${zoom},attributionControl:{compact:true},dragRotate:false,pitchWithRotate:false});
  map.touchZoomRotate.disableRotation();
  // The WebView often lays out after the page loads (size 0 at first): keep the canvas sized to the box.
  if(window.ResizeObserver){new ResizeObserver(function(){map.resize()}).observe(document.getElementById("m"));}
  window.addEventListener("resize",function(){map.resize()});
  var markers={},loaded=false,pendingLine=null,lineColor="#07C160";
  var ll=function(p){return [p.longitude,p.latitude]};
  function setLine(points,color){
    lineColor=color||lineColor;
    if(!loaded){pendingLine=points;return;}
    var data={type:"Feature",geometry:{type:"LineString",coordinates:(points||[]).map(ll)}};
    var src=map.getSource("zx-line");
    if(src){src.setData(data);return;}
    map.addSource("zx-line",{type:"geojson",data:data});
    map.addLayer({id:"zx-line",type:"line",source:"zx-line",layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":lineColor,"line-width":4}});
  }
  window.zx={
    markers:function(list){
      var keep={};
      (list||[]).forEach(function(m){
        keep[m.id]=1;var at=ll(m.point),mk=markers[m.id];
        if(mk){mk.setLngLat(at);return;}
        var opts={color:m.color,draggable:!!m.draggable};
        if(m.kind==="dot"){var el=document.createElement("div");el.className="zx-dot";el.style.background=m.color;opts={element:el,draggable:!!m.draggable};}
        mk=new maplibregl.Marker(opts).setLngLat(at).addTo(map);
        mk.on("dragend",function(){var p=mk.getLngLat();post({type:"dragend",id:m.id,latitude:p.lat,longitude:p.lng})});
        markers[m.id]=mk;
      });
      Object.keys(markers).forEach(function(id){if(!keep[id]){markers[id].remove();delete markers[id];}});
    },
    line:setLine,
    fit:function(points){
      if(!points||!points.length)return;
      if(points.length===1){map.easeTo({center:ll(points[0]),zoom:15,duration:500});return;}
      var b=new maplibregl.LngLatBounds(ll(points[0]),ll(points[0]));
      points.forEach(function(p){b.extend(ll(p))});
      map.fitBounds(b,{padding:40,maxZoom:16,duration:600});
    },
    fly:function(p,z){map.easeTo({center:ll(p),zoom:z||map.getZoom(),duration:450})}
  };
  map.on("click",function(e){post({type:"press",latitude:e.lngLat.lat,longitude:e.lngLat.lng})});
  map.on("dragstart",function(){post({type:"panstart"})});
  map.on("moveend",function(){var c=map.getCenter();post({type:"moveend",latitude:c.lat,longitude:c.lng})});
  map.on("load",function(){loaded=true;if(pendingLine){setLine(pendingLine);pendingLine=null;}});
  post({type:"ready"});
})();
</script></body></html>`;

export const WebMap = forwardRef<WebMapHandle, Props>(function WebMap(
  { center, zoom = 14, markers, line, lineColor, fit, style, onPress, onMarkerDragEnd, onRegionChange, onPanStart },
  ref,
) {
  const web = useRef<WebView>(null);
  const ready = useRef(false);
  // The page is built once with the first centre; later centre changes go through animateTo / fit.
  const source = useMemo(() => ({ html: html(center, zoom), baseUrl: "https://zhaoxi.app" }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const run = useCallback((script: string) => {
    if (ready.current) web.current?.injectJavaScript(`try{${script}}catch(e){};true;`);
  }, []);

  const markersJson = JSON.stringify(markers || []);
  const lineJson = line ? JSON.stringify(line) : null;
  const fitJson = fit?.length ? JSON.stringify(fit) : null;
  const pushState = useCallback(() => {
    run(`zx.markers(${markersJson});`);
    if (lineJson) run(`zx.line(${lineJson},${JSON.stringify(lineColor || "#07C160")});`);
  }, [run, markersJson, lineJson, lineColor]);
  useEffect(pushState, [pushState]);
  useEffect(() => { if (fitJson) run(`zx.fit(${fitJson});`); }, [run, fitJson]);

  useImperativeHandle(ref, () => ({
    animateTo: (point, z) => run(`zx.fly(${JSON.stringify(point)}${z ? `,${z}` : ""});`),
  }), [run]);

  const onMessage = (event: WebViewMessageEvent) => {
    let message: { type?: string; id?: string; latitude?: number; longitude?: number };
    try { message = JSON.parse(event.nativeEvent.data); } catch { return; }
    const point = typeof message.latitude === "number" && typeof message.longitude === "number" ? { latitude: message.latitude, longitude: message.longitude } : null;
    if (message.type === "ready") {
      ready.current = true;
      pushState();
      if (fitJson) run(`zx.fit(${fitJson});`);
    } else if (message.type === "press" && point) onPress?.(point);
    else if (message.type === "dragend" && point && message.id) onMarkerDragEnd?.(message.id, point);
    else if (message.type === "moveend" && point) onRegionChange?.(point);
    else if (message.type === "panstart") onPanStart?.();
  };

  return (
    <View style={[styles.wrap, style]}>
      <WebView
        ref={web}
        source={source}
        originWhitelist={["*"]}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        overScrollMode="never"
        setBuiltInZoomControls={false}
        androidLayerType="hardware"
        style={styles.web}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { overflow: "hidden", backgroundColor: "#F3EFEA" },
  web: { flex: 1, backgroundColor: "#F3EFEA" },
});
