import { buttonClassName } from '@plot/core/buttonVariants.js';

/**
 * The web button. Variants and sizes come from @plot/core/buttonVariants.js
 * and draw with the .btn family in styles/app.css; the rules for which one to
 * use are in docs/design/shared-design-system.md under "Buttons".
 *
 *   <Button variant="primary" onClick={save}>Save</Button>
 *   <Button variant="text" size="compact" onClick={close}>Cancel</Button>
 *
 * Any other prop (disabled, aria-*, ref, form) passes through to <button>.
 * `className` adds layout hooks only; never restyle the variant with it.
 *
 * @param {{ variant?: import('@plot/core/buttonVariants.js').ButtonVariant, size?: import('@plot/core/buttonVariants.js').ButtonSize, className?: string, type?: 'button' | 'submit' | 'reset' } & Record<string, any>} props
 */
export default function Button({ variant = 'secondary', size = 'regular', className = '', type = 'button', ...rest }) {
  return <button type={type} className={buttonClassName({ variant, size, className })} {...rest} />;
}
