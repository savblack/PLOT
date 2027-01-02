/**
 * Inline YouTube trailer player — native (iOS/Android).
 *
 * Plays the trailer INSIDE the app. The embed is wrapped in an HTML document
 * loaded with a real `baseUrl` origin (not navigated to /embed/ directly) —
 * loading the embed URL as the top document trips YouTube "Error 153"
 * (player configuration). `playsinline` + allowsInlineMediaPlayback keep it in
 * the panel; the fullscreen control still works.
 *
 * A `.web.tsx` sibling renders a plain <iframe>, so this file's
 * react-native-webview import never reaches the web bundle.
 */
import { useEffect, useRef, useState } from 'react';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

// A real, NON-youtube https origin. Framing the embed from a youtube.com origin
// trips "Error 153"; the embed must be framed cross-origin, with a matching
// ?origin= param so YouTube accepts the player configuration.
const BASE_URL = 'https://app.theplot.tv';

// `report` adds YouTube's own IFrame API so the page can say when the video is
// really playing (state 1), or that YouTube refused it. Nothing about the
// player itself changes.
const html = (key: string, muted: boolean, report: boolean) => `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>*{margin:0;padding:0}html,body{height:100%;background:#000;overflow:hidden}
.wrap{position:absolute;top:0;left:0;right:0;bottom:0}iframe{width:100%;height:100%;border:0}</style>
</head><body><div class="wrap">
<iframe id="p" src="https://www.youtube.com/embed/${key}?autoplay=1${muted ? '&mute=1' : ''}${report ? '&enablejsapi=1' : ''}&playsinline=1&rel=0&modestbranding=1&fs=1&origin=${encodeURIComponent(BASE_URL)}"
  allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
</div>${report ? `<script src="https://www.youtube.com/iframe_api"></script>
<script>function onYouTubeIframeAPIReady(){new YT.Player('p',{events:{onStateChange:function(e){if(e.data===1&&window.ReactNativeWebView)window.ReactNativeWebView.postMessage('playing')},onError:function(){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage('failed')}}})}</script>` : ''}</body></html>`;

// YouTube video IDs are exactly 11 URL-safe characters; reject anything else
// before it's interpolated into the embed HTML.
const isValidVideoKey = (key: string) => /^[\w-]{11}$/.test(key);

/**
 * `muted` starts it silent (For You's card); the player's own control turns the sound on.
 * `onPlaying` is called each time the video starts playing, so a caller can keep
 * its frame hidden until there is a picture to show. `onFailed` is called when
 * YouTube reports it cannot play the video.
 */
export function TrailerPlayer({ videoKey, muted = false, onPlaying, onFailed }: { videoKey: string; muted?: boolean; onPlaying?: () => void; onFailed?: () => void }) {
  if (!isValidVideoKey(videoKey)) return null;

  return (
    <WebView<object>
      source={{ html: html(videoKey, muted, !!onPlaying), baseUrl: BASE_URL }}
      onMessage={(e: WebViewMessageEvent) => {
        if (e.nativeEvent.data === 'playing') onPlaying?.();
        else if (e.nativeEvent.data === 'failed') onFailed?.();
      }}
      style={{ flex: 1, backgroundColor: '#000' }}
      originWhitelist={[BASE_URL, 'https://www.youtube.com', 'https://youtube.com']}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      allowsFullscreenVideo
      javaScriptEnabled
      domStorageEnabled
      // Fixed 16:9 embed never scrolls internally — let vertical drags over the
      // player pass through to the panel's ScrollView instead of being captured.
      scrollEnabled={false}
      nestedScrollEnabled
    />
  );
}

// One page that stays loaded and is handed a video at a time. YouTube's player
// code is fetched once, so each trailer after the first only has to fetch the
// video itself. `plotLoad(key)` plays a video muted; `plotStop()` pauses it.
// `plotPrime(key)` gets a video ready without showing it: it starts, is paused
// on its first frame and wound back, so a later plotLoad of the same key plays
// at once.
const deckHtml = `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="preconnect" href="https://www.youtube.com"><link rel="preconnect" href="https://i.ytimg.com">
<style>*{margin:0;padding:0}html,body{height:100%;background:#000;overflow:hidden}
.wrap{position:absolute;top:0;left:0;right:0;bottom:0}iframe{width:100%;height:100%;border:0}</style>
</head><body><div class="wrap"><div id="p"></div></div>
<script>
var player=null,ready=false,cur=null,mode='stop',pending=null;
function post(m){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(m)}
function start(k){cur=k;player.mute();player.loadVideoById(k)}
function plotLoad(k){if(!ready){pending=['play',k];return}mode='play';if(cur===k)player.playVideo();else start(k)}
function plotPrime(k){if(!ready){pending=['prime',k];return}if(cur===k)return;mode='prime';start(k)}
function plotStop(){pending=null;mode='stop';if(ready)player.pauseVideo()}
function onYouTubeIframeAPIReady(){player=new YT.Player('p',{width:'100%',height:'100%',
playerVars:{autoplay:1,mute:1,playsinline:1,rel:0,modestbranding:1,fs:1,origin:'${BASE_URL}'},
events:{onReady:function(){ready=true;post('ready');var p=pending;pending=null;if(p){if(p[0]==='play')plotLoad(p[1]);else plotPrime(p[1])}},
onStateChange:function(e){if(e.data!==1)return;if(mode==='play')post('playing:'+cur);else{player.pauseVideo();if(mode==='prime')player.seekTo(0,true)}},
onError:function(){var k=cur;cur=null;if(mode==='play'&&k)post('failed:'+k)}}})}
</script><script src="https://www.youtube.com/iframe_api"></script></body></html>`;

/**
 * A trailer player that is kept loaded and shown one video after another
 * (For You's feed). `videoKey` null pauses it. `onPlaying` and `onFailed` name
 * the video they are about, so a late report for an earlier one can be ignored.
 */
export function TrailerDeck({ videoKey, primeKey = null, onPlaying, onFailed }: {
  videoKey: string | null;
  /** A video to get ready while nothing is playing (the first pick, before For You is opened). */
  primeKey?: string | null;
  onPlaying: (key: string) => void; onFailed: (key: string) => void;
}) {
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const key = videoKey && isValidVideoKey(videoKey) ? videoKey : null;
  const prime = !key && primeKey && isValidVideoKey(primeKey) ? primeKey : null;
  useEffect(() => {
    if (!ready) return;
    web.current?.injectJavaScript(key ? `plotLoad('${key}');true;` : prime ? `plotPrime('${prime}');true;` : 'plotStop();true;');
  }, [ready, key, prime]);
  return (
    <WebView<object>
      ref={web}
      source={{ html: deckHtml, baseUrl: BASE_URL }}
      onMessage={(e: WebViewMessageEvent) => {
        const data = e.nativeEvent.data;
        if (data === 'ready') setReady(true);
        else if (data.startsWith('playing:')) onPlaying(data.slice(8));
        else if (data.startsWith('failed:')) onFailed(data.slice(7));
      }}
      style={{ flex: 1, backgroundColor: '#000' }}
      originWhitelist={[BASE_URL, 'https://www.youtube.com', 'https://youtube.com']}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      allowsFullscreenVideo
      javaScriptEnabled
      domStorageEnabled
      scrollEnabled={false}
      nestedScrollEnabled
    />
  );
}
