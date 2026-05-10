import React, { useState, useEffect, useMemo } from 'react';
import { Search, Tv, Globe, LayoutGrid, Info, MessageCircle, Bell } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from './lib/utils';
import { Channel, StreamData } from './types';
import ShakaPlayer from './components/ShakaPlayer';

const DATA_SOURCES = [
  'https://jtv-plus.jijenoh451.workers.dev/stream/data.json',
  'https://binge-giotv.pages.dev/data/id.json'
];
const TELEGRAM_LINK = 'https://t.me/STREAM4LIV';

export default function App() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [streamData, setStreamData] = useState<StreamData | null>(null);
  const [isPlayerOpen, setIsPlayerOpen] = useState(false);
  const [showTgPopup, setShowTgPopup] = useState(false);

  // Hash-based routing to support "subdomains" for each channel
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '');
      if (hash && channels.length > 0) {
        const channel = channels.find(c => c.id === hash);
        if (channel) {
          handleChannelClick(channel);
        }
      }
    };

    if (channels.length > 0) {
      handleHashChange();
    }
    
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [channels]);

  useEffect(() => {
    if (isPlayerOpen && selectedChannel) {
      document.title = `Playing: ${selectedChannel.name} | STREAMLIVE`;
      // Update hash if it's different to avoid redundant events
      if (window.location.hash !== `#${selectedChannel.id}`) {
        window.location.hash = selectedChannel.id;
      }
    } else if (!isPlayerOpen) {
      document.title = 'STREAMLIVE';
      // Only clear the hash if we're not waiting for channels to load a shared link
      // and if we actually closed a channel (selectedChannel was set)
      if (window.location.hash && !loading && selectedChannel) {
         window.location.hash = '';
      }
    }
  }, [isPlayerOpen, selectedChannel, loading]);

  useEffect(() => {
    const CACHE_KEY = 'streamlive_channels_cache';
    const CACHE_TIME_KEY = 'streamlive_channels_cache_time';
    const CACHE_DURATION = 1000 * 60 * 60; // 1 hour
    
    const fetchChannels = async () => {
      try {
        const cached = localStorage.getItem(CACHE_KEY);
        const cachedTime = localStorage.getItem(CACHE_TIME_KEY);
        
        if (cached && cachedTime) {
          const isExpired = Date.now() - parseInt(cachedTime) > CACHE_DURATION;
          try {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setChannels(parsed);
              if (!isExpired) {
                setLoading(false);
                return; // Use fresh enough cache
              }
            }
          } catch (e) {
            console.error('Failed to parse cache:', e);
          }
        }
        
        if (channels.length === 0) setLoading(true);
        
        const fetchPromises = DATA_SOURCES.map(url => 
          fetch(url).then(async res => {
            if (!res.ok) return [];
            const data = await res.json();
            
            let list: any[] = [];
            if (Array.isArray(data)) {
              list = data;
            } else if (data && typeof data === 'object' && Array.isArray(data.channels)) {
              list = data.channels;
            } else if (data && typeof data === 'object' && Array.isArray(data.result)) {
              list = data.result;
            }
            
            return list.map(ch => ({
              ...ch,
              _source: url // Track source for relative endpoints
            }));
          }).catch(err => {
            console.error(`Failed to fetch from ${url}:`, err);
            return [];
          })
        );

        const results = await Promise.all(fetchPromises);
        const combinedList = results.flat();
        
        // Normalize channel objects
        const normalizedChannels: Channel[] = combinedList
          .filter(ch => ch && typeof ch === 'object')
          .map(ch => ({
            id: String(ch.id || ch.channel_id || ch.id_php || ''),
            name: String(ch.channel_name || ch.name || ch.title || 'Unknown Channel'),
            logo: String(ch.channel_logo || ch.logo || ch.icon || ch.image || ''),
            category: ch.channel_genre || ch.category || ch.group || ch.genre || (ch._source?.includes('binge-giotv') ? 'Sports' : 'General'),
            language: ch.language || ch.lang || '',
            group: ch.group || ch.category || ch.channel_genre || (ch._source?.includes('binge-giotv') ? 'Sports' : ''),
            url: ch.channel_url || ch.url || ch.stream_url || '',
            kid: ch.keyId || ch.kid || ch.clearkey_id || '',
            key: ch.key || ch.clearkey_key || '',
            cookie: ch.cookie || '',
            _source: ch._source
          }))
          .filter(ch => ch.id && ch.name !== 'Unknown Channel');

        // Remove duplicates by ID
        const uniqueChannels = Array.from(new Map(normalizedChannels.map(item => [item.id, item])).values());

        if (uniqueChannels.length > 0) {
          setChannels(uniqueChannels);
          // Save to cache
          localStorage.setItem(CACHE_KEY, JSON.stringify(uniqueChannels));
          localStorage.setItem(CACHE_TIME_KEY, Date.now().toString());
        }
        
        setLoading(false);
      } catch (err) {
        console.error('Error fetching channels:', err);
        if (channels.length === 0) {
          setError('Failed to load channels. Please try again later.');
        }
        setLoading(false);
      }
    };

    fetchChannels();

    // Check if user has joined TG or dismissed
    const dismissed = localStorage.getItem('tg_dismissed');
    if (!dismissed) {
      setTimeout(() => setShowTgPopup(true), 2000);
    }
  }, []);

  const categories = useMemo(() => {
    const cats = new Set<string>();
    channels.forEach(ch => {
      if (ch.group && typeof ch.group === 'string') cats.add(ch.group);
      else if (ch.category && typeof ch.category === 'string') cats.add(ch.category);
      if (ch.language && typeof ch.language === 'string' && ch.language.length > 0) cats.add(ch.language);
    });
    const sorted = Array.from(cats).sort((a, b) => a.localeCompare(b));
    if (cats.has('Tamil')) {
      return ['Tamil', ...sorted.filter(c => c !== 'Tamil')];
    }
    return sorted;
  }, [channels]);

  const filteredChannels = useMemo(() => {
    const searchLow = (searchQuery || '').toLowerCase();
    return channels.filter(ch => {
      const nameLow = (ch.name || '').toLowerCase();
      const langLow = (ch.language || '').toLowerCase();
      
      const matchesSearch = nameLow.includes(searchLow) || langLow.includes(searchLow);
      const matchesCategory = selectedCategory === 'All' || 
                            ch.group === selectedCategory || 
                            ch.category === selectedCategory ||
                            ch.language === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [channels, searchQuery, selectedCategory]);

  const handleChannelClick = async (channel: Channel, autoOpen = true) => {
    try {
      setSelectedChannel(channel);
      setError(null);
      
      if (autoOpen) {
        if (channel.url) {
          setStreamData({
            url: channel.url,
            kid: channel.kid,
            clearkey: channel.key,
            cookie: channel.cookie
          });
          setIsPlayerOpen(true);
        } else {
          const sourceUrl = channel._source || DATA_SOURCES[0];
          const baseUrl = sourceUrl.substring(0, sourceUrl.lastIndexOf('/'));
          const rootUrl = sourceUrl.includes('/stream') ? sourceUrl.split('/stream')[0] : baseUrl;
          
          const endpoints = [
            `${baseUrl}/id.php?id=${channel.id}`,
            `${baseUrl}/play.php?id=${channel.id}`,
            `${baseUrl}/get_url?id=${channel.id}`,
            `${baseUrl}/play?id=${channel.id}`,
            `${baseUrl}/id?id=${channel.id}`,
            `${rootUrl}/id.php?id=${channel.id}`,
            `${rootUrl}/play.php?id=${channel.id}`,
            `${rootUrl}/get_url?id=${channel.id}`,
            `${rootUrl}/play?id=${channel.id}`,
            `${rootUrl}/id?id=${channel.id}`,
            `${rootUrl}/m3u8?id=${channel.id}`,
            `${rootUrl}/jio?id=${channel.id}`,
            `${sourceUrl.replace('data.json', 'id.php')}?id=${channel.id}`,
            `${sourceUrl.replace('data.json', 'play.php')}?id=${channel.id}`,
            `${sourceUrl.replace('id.json', 'id.php')}?id=${channel.id}`,
          ];

          let streamResponse = null;
          let lastError = '';
          let failedEndpoints = [];

          for (const endpoint of endpoints) {
            try {
              const res = await fetch(endpoint);
              if (res.ok) {
                streamResponse = res;
                break;
              }
              failedEndpoints.push(`${endpoint} (${res.status})`);
            } catch (e) {
              lastError = String(e);
              failedEndpoints.push(`${endpoint} (Error: ${lastError})`);
            }
          }
          
          if (streamResponse && streamResponse.ok) {
            const data = await streamResponse.json();
            const normalizedStream: StreamData = {
              url: data.channel_url || data.url || data.stream_url || data.link || (typeof data === 'string' ? data : ''),
              kid: data.keyId || data.kid || data.clearkey_id || '',
              clearkey: data.key || data.clearkey_key || data.keyValue || '',
              cookie: data.cookie || data.headers?.Cookie || ''
            };

            if (normalizedStream.url) {
              setStreamData(normalizedStream);
              setIsPlayerOpen(true);
            } else {
              throw new Error('No stream URL found in response');
            }
          } else {
            throw new Error(`Server returned ${streamResponse ? streamResponse.status : 'no response from endpoints'}`);
          }
        }
      }
    } catch (err) {
      console.error('Error opening channel:', err);
      setError(`Failed to load ${channel.name}. The source might be down or restricted.`);
    }
  };

  const handleCopyLink = (channel: Channel, e: React.MouseEvent) => {
    e.stopPropagation();
    const url = `${window.location.origin}${window.location.pathname}#${channel.id}`;
    navigator.clipboard.writeText(url);
    setError(`Link copied: ${channel.name}`);
    setTimeout(() => setError(null), 2000);
  };

  const handleDismissTg = () => {
    setShowTgPopup(false);
    localStorage.setItem('tg_dismissed', Date.now().toString());
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0a0a0a]">
        <div className="text-center">
          <div className="mb-4 inline-block h-12 w-12 rounded-full border-4 border-brand border-t-transparent animate-spin" />
          <div className="flex items-center text-xl font-black tracking-widest uppercase">
            <span className="text-white">STREAM</span>
            <span className="text-brand">LIVE</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-[#0a0a0a] text-white">
      {/* Navigation */}
      {!isPlayerOpen && (
        <>
          <header className="sticky top-0 z-40 bg-black/90 px-4 py-3 shadow-lg backdrop-blur-md border-b border-white/5">
            <div className="flex w-full items-center justify-between">
              <div className="flex items-center gap-2 group cursor-pointer" onClick={() => window.location.hash = ''}>
                <h1 className="text-lg font-black tracking-tighter sm:text-xl flex items-center">
                  <span className="text-white">STREAM</span>
                  <span className="text-brand">LIVE</span>
                </h1>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.location.reload()}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/5 text-white/60 hover:bg-white/10 hover:text-white transition-all shadow-md active:scale-90"
                  title="Refresh"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>
                </button>
              </div>
            </div>
          </header>

          {/* Search and Categories Section */}
          <div className="sticky top-[61px] z-30 bg-black/40 px-4 py-3 space-y-3 shadow-xl backdrop-blur-md border-b border-white/5">
            <div className="relative w-full">
              <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
              <input
                type="text"
                placeholder="Search for channels, languages..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-2xl border border-white/5 bg-white/10 py-3 pl-11 pr-4 text-sm outline-none transition-all focus:border-brand/50 focus:bg-white/20"
              />
            </div>

            {/* Category Bar */}
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {['All', ...categories].map((cat, idx) => (
                <button
                  key={`${cat}-${idx}`}
                  onClick={() => setSelectedCategory(cat)}
                  className={cn(
                    "shrink-0 rounded-xl px-4 py-2.5 text-[11px] font-bold transition-all duration-200 uppercase tracking-widest border",
                    selectedCategory === cat
                      ? "bg-brand text-white border-brand shadow-[0_0_20px_rgba(229,9,20,0.25)]"
                      : "bg-white/5 text-white/40 border-white/5 hover:bg-white/10 hover:text-white"
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Main Grid */}
      <main className="custom-scrollbar flex-1 overflow-y-auto px-4 pb-20">
        <div className="w-full">
            {filteredChannels.length === 0 ? (
              <div className="flex flex-col items-center justify-center pt-20 text-white/30 text-center">
                <Tv className="mb-4 h-16 w-16" />
                <p className="text-lg font-medium">No channels discovered</p>
                <p className="text-sm mb-6">Try exploring or checking your search query</p>
                <button 
                  onClick={() => window.location.reload()}
                  className="rounded-full bg-brand px-8 py-3 font-black uppercase tracking-widest text-white shadow-lg active:scale-95 transition-transform"
                >
                  Retry Now
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 gap-y-4 sm:gap-3 sm:gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10 3xl:grid-cols-12">
                {filteredChannels.map((ch, idx) => (
                  <div 
                    key={`${ch.id}-${idx}`}
                    onClick={() => handleChannelClick(ch)}
                    className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl bg-zinc-950 border border-white/5 hover:border-brand/40 transition-all shadow-lg aspect-square"
                  >
                    <div className="relative h-full w-full">
                      <button 
                        onClick={(e) => handleCopyLink(ch, e)}
                        className="absolute right-2 top-2 z-10 rounded-full bg-black/60 p-2.5 text-white/40 opacity-0 transition-opacity hover:bg-brand hover:text-white group-hover:opacity-100 sm:p-2"
                        title="Share Channel"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" x2="12" y1="2" y2="15"/></svg>
                      </button>

                      {ch.logo ? (
                        <img
                          src={ch.logo}
                          alt={ch.name || 'Channel'}
                          className="h-full w-full object-contain p-6 transition-transform group-hover:scale-110 sm:p-5"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-zinc-900/50 text-white/10">
                          <Tv className="h-12 w-12" />
                        </div>
                      )}
                      
                      {/* Name Overlay */}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/90 to-transparent p-3 pt-8">
                        <p className="line-clamp-1 text-[9px] font-black text-center text-white sm:text-[12px] uppercase tracking-wide">
                          {ch.name || 'Unknown'}
                        </p>
                        {ch.language && (
                          <p className="text-[7px] text-center uppercase tracking-widest text-brand/90 font-black mt-0.5 sm:text-[10px]">
                            {ch.language}
                          </p>
                        )}
                      </div>

                      <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand shadow-xl scale-0 group-hover:scale-100 transition-transform">
                          <div className="ml-1 h-0 w-0 border-y-[8px] border-l-[14px] border-transparent border-l-white"></div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
        </div>
      </main>

      {/* Floating TG Button */}
      <a
        href={TELEGRAM_LINK}
        target="_blank"
        rel="noopener noreferrer"
        className="fixed bottom-8 right-6 z-40 flex h-16 w-16 items-center justify-center rounded-full bg-sky-500 text-white shadow-2xl shadow-sky-500/40 transition-transform hover:scale-110 active:scale-90 sm:bottom-6"
      >
        <svg viewBox="0 0 24 24" className="h-8 w-8 fill-white"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"></path></svg>
      </a>

      {/* Player Modal */}
      <AnimatePresence>
        {isPlayerOpen && streamData && selectedChannel && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <ShakaPlayer
              url={streamData.url}
              kid={streamData.kid}
              clearkey={streamData.clearkey}
              cookie={streamData.cookie}
              channelName={selectedChannel.name}
              onClose={() => setIsPlayerOpen(false)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Error Toast */}
      <AnimatePresence>
        {error && (
          <motion.div 
            initial={{ y: 100, x: "-50%", opacity: 0 }}
            animate={{ y: 0, x: "-50%", opacity: 1 }}
            exit={{ y: 100, x: "-50%", opacity: 0 }}
            className="fixed bottom-10 left-1/2 z-[60] flex items-center justify-between rounded-lg bg-brand px-6 py-4 text-sm font-bold text-white shadow-2xl backdrop-blur-md min-w-[300px]"
          >
            <span>{error}</span>
            <button onClick={() => setError(null)} className="ml-4 p-1 hover:bg-white/20 rounded">✕</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Telegram Popup */}
      <AnimatePresence>
        {showTgPopup && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4 backdrop-blur-2xl">
            <motion.div 
              initial={{ scale: 0.8, opacity: 0, y: 50 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.8, opacity: 0, y: 50 }}
              className="w-full max-w-sm rounded-[2.5rem] border border-white/10 bg-gradient-to-br from-zinc-900 to-black p-10 text-center shadow-2xl"
            >
              <div className="mx-auto mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-sky-500 text-white shadow-xl shadow-sky-500/40">
                <svg viewBox="0 0 24 24" className="h-12 w-12 fill-white"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"></path></svg>
              </div>
              <h2 className="mb-2 text-3xl font-extrabold tracking-tight">Stay Updated!</h2>
              <p className="mb-8 text-sm leading-relaxed text-white/50">
                Join our Telegram for the latest channel additions and server notifications.
              </p>
              
              <div className="mb-10 flex justify-center gap-8">
                <div className="flex flex-col items-center">
                  <div className="bg-sky-500/10 p-2 rounded-lg mb-1">
                    <LayoutGrid className="h-6 w-6 text-sky-400" />
                  </div>
                  <span className="text-[10px] font-bold text-white/40 uppercase">New</span>
                </div>
                <div className="flex flex-col items-center">
                  <div className="bg-sky-500/10 p-2 rounded-lg mb-1">
                    <Bell className="h-6 w-6 text-sky-400" />
                  </div>
                  <span className="text-[10px] font-bold text-white/40 uppercase">Alerts</span>
                </div>
                <div className="flex flex-col items-center">
                  <div className="bg-sky-500/10 p-2 rounded-lg mb-1">
                    <MessageCircle className="h-6 w-6 text-sky-400" />
                  </div>
                  <span className="text-[10px] font-bold text-white/40 uppercase">Help</span>
                </div>
              </div>

              <div className="flex flex-col gap-4 w-full">
                <motion.a
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  href={TELEGRAM_LINK}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleDismissTg}
                  className="flex w-full items-center justify-center gap-3 rounded-2xl bg-sky-500 py-5 font-black text-white shadow-xl shadow-sky-500/30 transition-shadow text-lg"
                >
                  Join Telegram
                </motion.a>
                <button
                  onClick={handleDismissTg}
                  className="py-3 text-xs font-black text-white/30 hover:text-white/70 transition-colors tracking-[0.2em]"
                >
                  MAYBE LATER
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
