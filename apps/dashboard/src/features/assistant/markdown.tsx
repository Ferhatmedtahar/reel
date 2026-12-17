import { IconExternalLink } from '@tabler/icons-react';
import Markdown, { type Components } from 'react-markdown';
import { useMemo } from 'react';
import { Link } from 'react-router';
import remarkGfm from 'remark-gfm';
import { safeLink } from './safe-url.ts';

/**
 * Elements a reply may use. No `img` (an image URL would leak data the moment it renders), no raw HTML, no
 * iframes, forms or inputs. Anything else is unwrapped to its text.
 */
const ALLOWED = [
  'p',
  'br',
  'strong',
  'em',
  'del',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'hr',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
];

const makeComponents = (origin: string): Components => ({
  a({ href, children }) {
    const link = safeLink(href, origin);
    if (!link) return <span>{children}</span>;
    if (link.kind === 'internal') {
      return (
        <Link to={link.to} className="font-medium text-accent-ink underline underline-offset-2">
          {children}
        </Link>
      );
    }
    return (
      <a
        href={link.href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        referrerPolicy="no-referrer"
        className="inline-flex items-center gap-0.5 font-medium text-accent-ink underline underline-offset-2"
      >
        {children}
        <IconExternalLink size={12} stroke={2} aria-label="(opens in a new tab)" />
      </a>
    );
  },
  h1: ({ children }) => <h3 className="mt-4 text-base font-semibold first:mt-0">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-4 text-base font-semibold first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-3 text-sm font-semibold first:mt-0">{children}</h4>,
  h4: ({ children }) => <h4 className="mt-3 text-sm font-semibold first:mt-0">{children}</h4>,
  p: ({ children }) => <p className="my-2 leading-relaxed first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-line-strong pl-3 text-muted">
      {children}
    </blockquote>
  ),
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-lg border border-line bg-sunken p-3 font-mono text-xs leading-relaxed">
      {children}
    </pre>
  ),
  code: ({ children, className }) => (
    <code className={`${className ?? ''} rounded bg-sunken px-1 py-0.5 font-mono text-[0.85em]`}>
      {children}
    </code>
  ),
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-xs">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-line px-2 py-1.5 text-left font-semibold">{children}</th>
  ),
  td: ({ children }) => <td className="border-b border-line px-2 py-1.5 align-top">{children}</td>,
  hr: () => <hr className="my-3 border-line" />,
});

/** Untrusted urls never reach the DOM through react-markdown: `a` re-checks them above, nothing else has one. */
const dropUrl = () => '';

/**
 * Renders an assistant reply. Untrusted text: no raw HTML (`skipHtml`), an element allowlist, links checked
 * by `safeLink`, never `dangerouslySetInnerHTML`.
 */
export function SafeMarkdown({ text, origin }: { text: string; origin?: string }) {
  const components = useMemo(() => makeComponents(origin ?? window.location.origin), [origin]);
  return (
    <div className="text-sm text-ink [overflow-wrap:anywhere]">
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        allowedElements={ALLOWED}
        unwrapDisallowed
        components={components}
        urlTransform={(url, key) => (key === 'href' ? url : dropUrl())}
      >
        {text}
      </Markdown>
    </div>
  );
}
