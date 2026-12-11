import { useState } from 'react';
import { Button } from '../../shared/ui/button.tsx';

/** The one-line install. The script reads its key from data-key and sends to the origin it came from. */
export function InstallSnippet({ publicKey }: { publicKey: string }) {
  const [copied, setCopied] = useState(false);
  const snippet = `<script src="${window.location.origin}/sdk.js" data-key="${publicKey}" defer></script>`;
  return (
    <div className="flex flex-col gap-2 text-left">
      <code className="block overflow-x-auto whitespace-pre rounded-lg border border-line bg-sunken px-3 py-2.5 font-mono text-xs">
        {snippet}
      </code>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted">Paste it before the closing head tag of your site.</p>
        <Button
          className="h-8 text-xs"
          onClick={() => {
            void navigator.clipboard.writeText(snippet).then(() => setCopied(true));
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}
