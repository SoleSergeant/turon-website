import React, { useEffect, useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { openPrivateFile, privateFileUrl } from '@/lib/privateFile';

/** Opens an applicant's file (see lib/privateFile.ts). Looks like the link it replaces. */
export function PrivateFileLink({ value, className, children }: { value: string | null | undefined; className?: string; children: React.ReactNode }) {
  const { toast } = useToast();
  return (
    <button
      type="button"
      className={className}
      onClick={async e => {
        e.stopPropagation();
        try { await openPrivateFile(value); }
        catch { toast({ title: "Couldn't open the file", description: 'It may have been replaced or removed. Reload the page and try again.', variant: 'destructive' }); }
      }}
    >
      {children}
    </button>
  );
}

/** A picture from the private bucket; nothing is shown if it can't be read. */
export function PrivateImage({ value, alt, className }: { value: string | null | undefined; alt: string; className?: string }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    setSrc(undefined);
    privateFileUrl(value).then(url => { if (!cancelled) setSrc(url); }).catch(() => {});
    return () => { cancelled = true; };
  }, [value]);
  return src ? <img src={src} alt={alt} className={className} onError={() => setSrc(undefined)} /> : null;
}
