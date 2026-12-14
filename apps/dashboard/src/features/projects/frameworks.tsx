import {
  IconBrandAngular,
  IconBrandHtml5,
  IconBrandNextjs,
  IconBrandNuxt,
  IconBrandReact,
  IconBrandSvelte,
  IconBrandVue,
  type Icon,
} from '@tabler/icons-react';

export interface Framework {
  id: string;
  label: string;
  icon: Icon;
  /** Brand colour of the logo. null = the text colour, so it works in light and dark mode. */
  color: string | null;
}

/**
 * What the setup wizard can install into (`FrameworkId` in packages/sdk/src/setup.ts). React, Vue and Svelte
 * are covered through Vite. Only list what the wizard really handles.
 */
export const SUPPORTED_FRAMEWORKS: readonly Framework[] = [
  { id: 'next', label: 'Next.js', icon: IconBrandNextjs, color: null },
  { id: 'react', label: 'React', icon: IconBrandReact, color: '#61DAFB' },
  { id: 'vue', label: 'Vue', icon: IconBrandVue, color: '#42B883' },
  { id: 'svelte', label: 'Svelte', icon: IconBrandSvelte, color: '#FF3E00' },
  { id: 'sveltekit', label: 'SvelteKit', icon: IconBrandSvelte, color: '#FF3E00' },
  { id: 'nuxt', label: 'Nuxt', icon: IconBrandNuxt, color: '#00DC82' },
  { id: 'angular', label: 'Angular', icon: IconBrandAngular, color: '#DD0031' },
  { id: 'html', label: 'HTML', icon: IconBrandHtml5, color: '#E34F26' },
];

/** The supported frameworks as chips with their logos. The logos are decorative; the label is the text. */
export function FrameworkChips({ label, className = '' }: { label?: string; className?: string }) {
  return (
    <div className={`flex flex-col items-center gap-2 ${className}`}>
      <ul
        aria-label={label ?? 'Supported frameworks'}
        className="flex flex-wrap justify-center gap-1.5"
      >
        {SUPPORTED_FRAMEWORKS.map(({ id, label: name, icon: IconCmp, color }) => (
          <li
            key={id}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-sunken px-2 py-0.5 text-xs"
          >
            <IconCmp
              size={14}
              stroke={1.75}
              aria-hidden="true"
              style={{ color: color ?? 'currentColor' }}
            />
            {name}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">React, Vue and Svelte through Vite.</p>
    </div>
  );
}
