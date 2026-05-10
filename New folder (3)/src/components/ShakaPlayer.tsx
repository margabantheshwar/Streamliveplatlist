import React, { useEffect, useRef } from 'react';

// We use the global shaka object provided by the CDN in index.html
// to ensure we use version 4.16.3 as requested and to avoid bundling issues.

interface ShakaPlayerProps {
  url: string;
  kid?: string;
  clearkey?: string;
  cookie?: string;
  onClose: () => void;
  channelName: string;
}

const ShakaPlayer: React.FC<ShakaPlayerProps> = ({ url, kid, clearkey, cookie, onClose, channelName }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const uiRef = useRef<any>(null);

  useEffect(() => {
    // Access shaka from window
    const shaka = (window as any).shaka;
    if (!shaka) {
      console.error('Shaka Player library not found');
      return;
    }

    // BLOCK Shaka's HttpFetch polyfill if not already blocked
    if (shaka.polyfill && shaka.polyfill.HttpFetch) {
      shaka.polyfill.HttpFetch.install = () => {
        console.log('HttpFetch polyfill install suppressed in component');
      };
    }

    // Disable Fetch in networking engine to force XHR
    if (shaka.net && shaka.net.HttpFetchPlugin) {
      shaka.net.HttpFetchPlugin.isSupported = () => false;
    }

    // Only install essential polyfills manually
    if (shaka.polyfill) {
      try {
        if (shaka.polyfill.MediaSource) shaka.polyfill.MediaSource.install();
        if (shaka.polyfill.MediaCapabilities) shaka.polyfill.MediaCapabilities.install();
        if (shaka.polyfill.VideoPlaybackQuality) shaka.polyfill.VideoPlaybackQuality.install();
        if (shaka.polyfill.PatchedMediaKeys) shaka.polyfill.PatchedMediaKeys.install();
      } catch (e) {
        console.warn('Safe polyfill install encountered an issue:', e);
      }
    }

    if (!shaka.Player.isBrowserSupported()) {
      console.error('Browser not supported for Shaka Player');
      return;
    }

    const initPlayer = async () => {
      if (!videoRef.current || !containerRef.current) return;

      const player = new shaka.Player(videoRef.current);
      playerRef.current = player;

      // Wrap UI initialization in try-catch to allow playback even if UI fails
      try {
        const ui = new shaka.ui.Overlay(player, containerRef.current, videoRef.current);
        uiRef.current = ui;
        ui.configure({
          addSeekBar: true,
          controlPanelElements: [
            'play_pause', 'mute', 'volume', 'time_and_duration', 
            'spacer', 'quality', 'fullscreen', 'overflow_menu'
          ],
        });
      } catch (e) {
        console.warn('Shaka UI Overlay failed to initialize, using native controls:', e);
        if (videoRef.current) videoRef.current.controls = true;
      }

      player.getNetworkingEngine().registerRequestFilter((type: any, request: any) => {
        request.headers['Referer'] = 'https://www.jiotv.com/';
        request.headers['User-Agent'] = 'plaYtv/7.1.5 (Linux;Android 13) ExoPlayerLib/2.11.6';
        
        if (cookie) {
          request.headers['Cookie'] = cookie;
          const isMedia = type === shaka.net.NetworkingEngine.RequestType.MANIFEST || 
                          type === shaka.net.NetworkingEngine.RequestType.SEGMENT;
          
          if (isMedia && request.uris && request.uris[0] && !request.uris[0].includes('__hdnea__=')) {
            const sep = request.uris[0].includes('?') ? '&' : '?';
            request.uris[0] += sep + cookie;
          }
        }
      });

      if (kid && clearkey) {
        player.configure({
          drm: {
            clearKeys: { [kid]: clearkey },
          },
        });
      }

      try {
        await player.load(url);
        if (videoRef.current) {
          videoRef.current.play().catch(e => console.log('Autoplay blocked:', e));
        }
      } catch (error) {
        console.error('Error loading stream:', error);
      }
    };

    initPlayer();

    return () => {
      if (playerRef.current) {
        playerRef.current.destroy().catch(() => {});
      }
      if (uiRef.current) {
        try { uiRef.current.destroy(); } catch (e) {}
      }
    };
  }, [url, kid, clearkey, cookie]);

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      <div className="flex items-center justify-between p-4 bg-black/80 backdrop-blur-2xl absolute top-0 left-0 right-0 z-10 border-b border-white/5">
        <div className="flex items-center gap-3 w-full">
          <button 
            onClick={onClose}
            className="flex h-12 w-12 shrink-0 items-center justify-center bg-white/10 active:bg-white/20 rounded-full transition-colors text-white shadow-lg"
            title="Back"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
          </button>
          <div className="flex flex-col min-w-0 flex-1 ml-1">
            <div className="flex items-center gap-2">
              <div className="live-dot shrink-0" />
              <span className="text-[10px] font-black tracking-[0.2em] text-brand uppercase truncate overflow-hidden">Live Now</span>
            </div>
            <h2 className="text-base font-black text-white truncate leading-tight">{channelName}</h2>
          </div>
        </div>
      </div>

      <div ref={containerRef} className="flex-1 w-full h-full bg-black">
        <video 
          ref={videoRef} 
          className="w-full h-full object-contain" 
          autoPlay 
          playsInline 
        />
      </div>
    </div>
  );
};

export default ShakaPlayer;
