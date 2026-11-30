'use client';

import React, { useState } from 'react';
import { Tv, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { StreamType, validateAndNormalizeStreamUrl } from '@/lib/streams';

interface LiveStreamEmbedProps {
  streamType: StreamType;
  streamUrl: string;
}

export default function LiveStreamEmbed({ streamType, streamUrl }: LiveStreamEmbedProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  if (streamType === 'none' || !streamUrl) {
    return null;
  }

  const normalized = validateAndNormalizeStreamUrl(streamType, streamUrl);
  if (!normalized.ok || !normalized.embedUrl) {
    return null;
  }

  const providerLabel = streamType === 'kick' ? 'Kick Stream' : 'YouTube Live';

  return (
    <div className="bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden shadow-xl mb-6">
      {/* Stream header */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-zinc-900 border-b border-zinc-800">
        <div className="flex items-center space-x-2">
          <div className="flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
            <span className="tracking-wide uppercase text-[10px]">LIVE</span>
          </div>
          <Tv className="w-4 h-4 text-zinc-400" />
          <span className="text-xs font-bold text-zinc-200">{providerLabel}</span>
        </div>

        <div className="flex items-center space-x-2">
          <a
            href={normalized.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1 text-zinc-500 hover:text-zinc-300 text-xs flex items-center space-x-1 transition-colors"
            title="Open in new tab"
          >
            <span className="hidden sm:inline text-[11px]">External</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Video player */}
      {isExpanded && (
        <div className="relative aspect-video w-full bg-black">
          <iframe
            src={normalized.embedUrl}
            className="w-full h-full border-0"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      )}
    </div>
  );
}
