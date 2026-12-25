/**
 * Values a person may type for a token, each with the property of CSS that it
 * is for: a browser takes it there. `ink` in a shadow is `--color-ink`.
 */
export const GOOD_VALUES: [
  name: string,
  present: string,
  typed: string,
  property: string,
][] = [
  // Letter spacing is a `--text-*` too, in em, and is often negative.
  ['--text-tracking', '0.02em', '-0.02em', 'letter-spacing'],
  ['--text-tracking', '-0.02em', '0.04em', 'letter-spacing'],
  ['--text-tracking', '0', '-0.5px', 'letter-spacing'],
  ['--text-tracking', '0.02em', 'normal', 'letter-spacing'],
  ['--text-caps', '0', '0.08em', 'letter-spacing'],
  ['--text-caps', '0.08em', '0', 'letter-spacing'],
  // So is the height of a line, with a unit or without.
  ['--text-lead', '1.5', '150%', 'line-height'],
  ['--text-lead', '1.5', '24px', 'line-height'],
  ['--text-lead', '1.5', '1.4', 'line-height'],
  ['--text-lead', '1.5', 'calc(24 / 16)', 'line-height'],
  ['--text-line-tight', '24px', '1.2', 'line-height'],
  ['--text-line-tight', '150%', '1.2', 'line-height'],
  ['--text-weight', '600', '700', 'font-weight'],
  ['--text-body', '1.0625rem', '17px', 'font-size'],
  ['--text-body', '1.0625rem', '1.5E1px', 'font-size'],
  ['--text-body', '1.0625rem', 'clamp(1rem, 0.5rem + 2vw, 2rem)', 'font-size'],
  ['--text-body', '1.0625rem', 'larger', 'font-size'],
  ['--text-body', '1rem', 'max(16px, calc(1rem * (1 + 1 / 8)))', 'font-size'],
  // A present 0 is no number: it is a length without its unit.
  ['--space-0', '0', '4px', 'padding'],
  ['--space-0', '0', '0.02em', 'padding'],
  ['--space-0', '4px', '0', 'padding'],
  ['--space-2', '8px', '4px 8px', 'padding'],
  ['--space-2', '8px', 'calc(1rem / 2)', 'padding'],
  ['--space-2', '8px', 'calc(100% - 2 * (8px + 1vw))', 'padding'],
  ['--space-2', '8px', 'env(safe-area-inset-bottom, 8px)', 'padding'],
  ['--space-2', '8px', 'auto', 'margin'],
  ['--space-2', '8px', '-8px', 'margin'],
  ['--space-touch', '44px', '2.75rem', 'min-height'],
  ['--space-ring', '3px', '.1875rem', 'outline-width'],
  ['--space-column', '34rem', 'min(34rem, 100%)', 'max-width'],
  ['--space-column', '34rem', '65ch', 'max-width'],
  ['--space-column', '34rem', 'none', 'max-width'],
  ['--space-column', '34rem', '1fr', 'grid-template-columns'],
  ['--space-ratio', '1.5', '1.25', 'line-height'],
  ['--radius-m', '6px', 'calc(1rem / 2)', 'border-radius'],
  ['--radius-m', '6px', 'calc((1rem + 2px) / 2) 4px / 50%', 'border-radius'],
  ['--radius-m', '0', '4px', 'border-radius'],
  ['--radius-m', '6px', '0', 'border-radius'],
  ['--shadow-card', '0 1px 2px #0003', '0 2px 8px color-mix(in srgb, rgb(42 31 26) 20%, transparent)', 'box-shadow'],
  ['--shadow-card', '0 1px 2px #0003', '0 2px 8px rgba(0,0,0,.2)', 'box-shadow'],
  ['--shadow-card', '0 1px 2px #0003', '0 1px 2px hsl(20,30%,40%), 0 calc(1rem / 2) 24px -4px #0002', 'box-shadow'],
  ['--shadow-card', '0 1px 2px #0003', 'inset 0 0 0 1px #0003, 0 2px 0 0 red', 'box-shadow'],
  ['--shadow-card', '0 1px 2px #0003', 'none', 'box-shadow'],
  ['--shadow-card', 'none', '0 1px 2px #0003', 'box-shadow'],
  ['--motion-none', '0', '200ms', 'transition-duration'],
  ['--motion-quick', '200ms', '.2s', 'transition-duration'],
  ['--motion-quick', '200ms', 'calc(100ms * 2)', 'transition-duration'],
  ['--motion-quick', '200ms', '200ms ease-out', 'transition'],
  ['--motion-quick', '200ms', '200ms cubic-bezier(.2, 0, 0, 1) 50ms', 'transition'],
  ['--motion-ease', 'ease-out', 'cubic-bezier(.2, 0, 0, 1)', 'transition-timing-function'],
  ['--motion-rise', '8px', '0.5rem', 'margin'],
  ['--motion-shift', '0', '8px', 'margin'],
  // Of a form that the rules do not know, so it is not for them to judge.
  ['--text-weight', '600', 'bold', 'font-weight'],
  ['--text-strong', 'bold', '700', 'font-weight'],
  ['--text-strong', '700', 'bold', 'font-weight'],
  ['--text-tracking', 'normal', '-0.02em', 'letter-spacing'],
  ['--text-lead', 'normal', '1.4', 'line-height'],
  ['--text-family', 'Georgia, serif', '"Iowan Old Style", Palatino, serif', 'font-family'],
  ['--text-body', '1rem', '600 16px/1.5 serif', 'font'],
  ['--text-body', '1rem', 'calc(1rem + abs(-2px))', 'font-size'],
  ['--text-body', '1rem', 'calc(1rem * pi)', 'font-size'],
  ['--text-body', '1rem', 'calc(1rem * -1 + 100vw / 20 + (2px - -1px))', 'font-size'],
  ['--space-2', '8px', '8px auto', 'margin'],
  ['--space-2', '8px', 'none', 'max-width'],
  ['--space-ring', '3px', 'thin', 'outline-width'],
  ['--space-ratio', '1.5', '16/9', 'aspect-ratio'],
  ['--space-column', '1fr', 'repeat(3, 1fr)', 'grid-template-columns'],
  ['--space-column', '34rem', 'minmax(0, 1fr) 20rem', 'grid-template-columns'],
  ['--shadow-card', '0 1px 2px #0003', '0 2px 8px CanvasText', 'box-shadow'],
  // A hue that is left out is none the less one that the rules can read.
  ['--shadow-card', '0 1px 2px #0003', '0 1px 2px hsl(none 0% 50%)', 'box-shadow'],
  ['--shadow-card', '0 1px 2px #0003', '0 1px 2px oklch(0.5 0 none / .2)', 'box-shadow'],
  ['--shadow-card', '0 1px 2px #0003', '0 1px,5px 4px #0003', 'box-shadow'],
  ['--shadow-card', '0 1px 2px #0003', 'inset 0 1px 2px tomato', 'box-shadow'],
  ['--shadow-card', '0 1px 2px #0003', 'unset', 'box-shadow'],
  ['--motion-quick', '200ms', 'opacity 200ms ease-out', 'transition'],
  ['--motion-quick', '200ms', 'all 200ms ease-out', 'transition'],
  ['--motion-quick', '200ms', '200ms, 100ms', 'transition-duration'],
  ['--motion-ease', 'ease-out', '200ms ease-in', 'transition'],
]

/** What a browser would drop for that token, and what is suggested for it. */
export const SLIPS: [
  name: string,
  present: string,
  typed: string,
  right?: string,
][] = [
  ['--text-tracking', '-0.02em', '-0,02em', '-0.02em'],
  ['--text-tracking', '0.02em', '0.04', '0.04em'],
  ['--text-tracking', '0', '4', '4px'],
  ['--text-body', '1rem', '1.5', '1.5rem'],
  ['--text-body', '1rem', '1.5.5px'],
  ['--text-body', '1rem', '1..5px'],
  ['--text-body', '1rem', '-16px'],
  ['--text-body', '1rem', '16px 18px'],
  ['--text-headline', '2rem', '1.5', '1.5rem'],
  ['--text-lead', '1.5', '1,4', '1.4'],
  ['--space-0', '0', '4', '4px'],
  ['--space-2', '8px', '4 8', '4px 8px'],
  ['--space-2', '8px', '4px 8', '4px 8px'],
  ['--space-2', '8px', 'calc(4 * 2)'],
  ['--space-2', '0.5rem', 'calc(var(--space-1)+1rem)', 'calc(var(--space-1) + 1rem)'],
  ['--space-2', '8px', 'calc(100%-2*(8px+1vw))', 'calc(100% - 2*(8px + 1vw))'],
  ['--space-2', '8px', '8 px 1,5rem', '8px 1.5rem'],
  ['--radius-m', '0', '4', '4px'],
  ['--radius-m', '6px', '4px / 8px / 2px'],
  ['--radius-m', '6px', '1,5rem', '1.5rem'],
  ['--shadow-card', '0 1px 2px #0003', '0 2 8 rgba(0,0,0,.2)', '0 2px 8px rgba(0,0,0,.2)'],
  ['--shadow-card', '0 1px 2px #0003', '0 2 8 hsl(20,30%,40%)', '0 2px 8px hsl(20,30%,40%)'],
  ['--shadow-card', '0 1px 2px #0003', '0 1,5px 4px rgba(0,0,0,.2)', '0 1.5px 4px rgba(0,0,0,.2)'],
  ['--shadow-card', '0 1px 2px #0003', '0 2 8 #0003, 0 1 2 #0002', '0 2px 8px #0003, 0 1px 2px #0002'],
  ['--shadow-card', '0 1px 2px #0003', '0 2 8, 0 1 2', '0 2px 8px, 0 1px 2px'],
  // `8,0` is 8.0 as anyone types it, which leaves nothing that it can be.
  ['--shadow-card', '0 1px 2px #0003', '0 2 8,0 1 2'],
  ['--shadow-card', '0 1px 2px #0003', '0 2,5 8 #0003', '0 2.5px 8px #0003'],
  ['--shadow-card', '0 1px 2px #0003', '0 1,5px 4 #0003', '0 1.5px 4px #0003'],
  ['--shadow-card', '0 1px 2px #0003', '0 2,5 8 rgba(0,0,0,.2)', '0 2.5px 8px rgba(0,0,0,.2)'],
  // A word that is none of CSS for it.
  ['--shadow-card', '0 1px 2px #0003', '0 1px 2px bluish'],
  ['--shadow-card', 'none', '0 1px 2px bluish'],
  ['--text-lead', '1.5', 'banana'],
  ['--text-body', 'large', 'medium-ish'],
  ['--text-body', '1rem', 'Georgia, serif'],
  ['--text-weight', '600', 'boldish'],
  ['--space-2', '8px', '8px autp'],
  ['--space-2', 'auto', 'big'],
  ['--space-2', '8px', 'auto 8', 'auto 8px'],
  ['--radius-m', '6px', 'round'],
  ['--radius-m', '6px', '4px/8px banana'],
  ['--motion-quick', '200ms', 'soon'],
  ['--motion-quick', '200ms', '200ms esae-out'],
  ['--motion-quick', '200ms', 'opacity 200', 'opacity 200ms'],
  ['--shadow-card', '0 1px 2px #0003', '0 1px 2px #00033'],
  ['--shadow-card', '0 1px 2px #0003', '0 #0003 2px 8px'],
  ['--shadow-card', '0 1px 2px #0003', '0 2 8 var(--color-ink)', '0 2px 8px var(--color-ink)'],
  ['--shadow-card', '0 1px 2px #0003', '0 2% 8px #0003'],
  ['--motion-none', '0', '200', '200ms'],
  ['--motion-quick', '200ms', '0', '0ms'],
  ['--motion-quick', '200ms', '4px'],
  ['--motion-ease', 'ease-out', '200ms'],
  ['--motion-ease', 'ease-out', 'ease-in ease-out'],
  ['--motion-quick', '.2s', '200', '200ms'],
  ['--motion-quick', '200ms', '0.2', '0.2s'],
  ['--motion-quick', '200ms', '0,2', '0.2s'],
  ['--motion-quick', '200ms', '0,2s', '0.2s'],
  // It may be either.
  ['--motion-quick', '200ms', '5'],
  ['--space-2', '1rem', '4'],
  ['--space-2', '1rem', '12', '12px'],
  ['--text-weight', '600', '24px'],
  ['--text-weight', '600', '700 px'],
  ['--space-2', '8px', '4xp'],
  ['--space-2', '8px', '4px, 8px'],
  ['--space-2', '8px', 'calc(8px +2px)', 'calc(8px + 2px)'],
  ['--space-2', '8px', 'calc(8px+ 2px)', 'calc(8px + 2px)'],
  ['--space-2', '8px', 'calc(8px -2px)', 'calc(8px - 2px)'],
  ['--space-2', '8px', 'calc(var(--space-1) +1rem)', 'calc(var(--space-1) + 1rem)'],
  // A colour that the rules read themselves and find wrong, in a shadow too.
  ['--shadow-card', '0 1px 2px #0003', '0 2px 8px rgba(0,0,0,0,2)'],
  ['--shadow-card', '0 1px 2px #0003', '0 2px 8px rgb(0 0 0 / 0,2)'],
  ['--shadow-card', '0 1px 2px #0003', '0 2px 8px oklch(0,2 0 0 / 0,3)'],
  ['--shadow-card', '0 1px 2px #0003', '0 2px 8px rgb(0 0)'],
  ['--shadow-card', '0 1px 2px #0003', '0 2 8 rgba(0,0,0,0,2)'],
  ['--shadow-card', '0 1px 2px #0003', '0 2,5px 8px rgba(0,0,0,0,2)'],
  // A number alone has a decimal comma, and is no list of two.
  ['--motion-press', '0.97', '0,95', '0.95'],
  ['--motion-rise', '8px', '1,5rem', '1.5rem'],
  // The name of a token without its var().
  ['--space-2', '8px', '--space-1', 'var(--space-1)'],
  // A unit is meant again only by a number near the one it has.
  ['--space-column', '65ch', '720'],
  ['--space-column', '65ch', '72', '72ch'],
  ['--space-column', '80%', '9'],
]

/**
 * What the rules let pass and no property of its kind takes: the browser is
 * asked, and says so. With why the rules leave each alone.
 */
export const ONLY_A_BROWSER: [name: string, present: string, typed: string][] = [
  // Sums and other functions are not read here.
  ['--text-body', '1rem', 'clamp(1rem, 2,5vw, 3rem)'],
  ['--text-body', '1rem', 'clamp(2rem,6vw,5)'],
  ['--space-2', '8px', 'calc(1rem 2px)'],
  ['--space-2', '8px', 'calc(1rem +)'],
  ['--space-2', '8px', 'calc(1rem + 2)'],
  ['--space-2', '8px', 'calc(2 (1rem + 2px))'],
  ['--motion-ease', 'cubic-bezier(.2, 0, 0, 1)', 'cubic-bezier(.2, 0, 0)'],
  // Nor is what stands between the parts of a value.
  ['--space-2', '8px', '8px * 2'],
  ['--space-2', '8px', '16px / 2'],
  ['--space-2', '8px', '8px + 4px'],
  ['--space-2', '8px', '1rem*1.2'],
  ['--space-2', '8px', '2x'],
  ['--space-2', '8px', '8-12'],
  ['--shadow-card', '0 1px 2px #0003', '0 2px 8px color-mix(in srgb, banana, red)'],
  ['--color-ink', '#111', 'color-mix(in srgb, banana, red)'],
  ['--color-ink', '#111', 'lab(banana)'],
]

const NUMBERS = ['0', '1', '1,5', '2,25', '0,5', '4', '8', '0.2', '.2', '0,2', '16', '24', '200', '1200']
const PRESENTS = [
  ['--text-body', '1rem'], ['--text-body', '17px'], ['--text-lead', '1.5'],
  ['--text-tracking', '-0.02em'], ['--text-weight', '600'],
  ['--space-2', '8px'], ['--space-2', '0.5rem'], ['--space-0', '0'],
  ['--radius-m', '6px'], ['--motion-quick', '200ms'], ['--motion-quick', '.2s'],
  ['--motion-none', '0'],
] as const
/** The last is none: a decimal comma in it makes one number too many. */
export const NO_COLOUR = ' rgba(0,0,0,0,2)'
const COLOURS = ['', ' #0003', ' rgba(0,0,0,.2)', ' rgb(0 0 0 / 20%)', ' hsl(20,30%,40%)', NO_COLOUR]

const endings = (number: string) => ['', 'px', ' px', 'rem', 'ms', 's', ' s'].map(unit => number + unit)

/** Slips and right values alike, of every number with and without a unit. */
export const MANY: [name: string, present: string, typed: string][] = [
  ...PRESENTS.flatMap(([name, present]) =>
    NUMBERS.flatMap(endings).flatMap((typed): [string, string, string][] => [
      [name, present, typed],
      [name, present, `${typed} 8`],
      [name, present, `calc(${typed} +2px)`],
    ]),
  ),
  ...COLOURS.flatMap(colour =>
    ['1,5', '1,5px', '2', '2px', '.5'].flatMap(y =>
      ['4', '4px', '4,5', '4,5px'].flatMap(blur => {
        const layer = `0 ${y} ${blur}${colour}`

        return [
          layer, `inset ${layer}`, `${layer}, 0 1,5 2${colour}`, `${layer},0 1 2${colour}`,
        ].map((typed): [string, string, string] => ['--shadow-card', '0 1px 2px #0003', typed])
      }),
    ),
  ),
]
