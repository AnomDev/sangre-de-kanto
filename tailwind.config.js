/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  /* `hover:` solo en dispositivos con ratón: en el móvil un toque dejaba la casilla o el botón "iluminado" hasta tocar otra cosa. */
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      keyframes: {
        flash: {
          '0%': { filter: 'brightness(1.9)' },
          '100%': { filter: 'brightness(1)' },
        },
        drop: {
          '0%': { transform: 'translateY(-18%) scale(1.14)', filter: 'brightness(1.5)' },
          '60%': { transform: 'translateY(2%) scale(0.98)' },
          '100%': { transform: 'none', filter: 'none' },
        },
        pop: {
          '0%': { transform: 'scale(0.5)', opacity: '0' },
          '60%': { transform: 'scale(1.2)', opacity: '1' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        bump: {
          '0%': { transform: 'scale(1)' },
          '35%': { transform: 'scale(1.5)' },
          '100%': { transform: 'scale(1)' },
        },
        rise: {
          '0%': { transform: 'translateY(14px) scale(0.94)', opacity: '0' },
          '100%': { transform: 'none', opacity: '1' },
        },
        reveal: {
          '0%': { transform: 'perspective(500px) rotateY(90deg) scale(0.8)', opacity: '0' },
          '60%': { transform: 'perspective(500px) rotateY(-12deg) scale(1.08)', opacity: '1' },
          '100%': { transform: 'perspective(500px) rotateY(0) scale(1)', opacity: '1' },
        },
        fade: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
      animation: {
        flash: 'flash 0.9s ease-out 1',
        drop: 'drop 0.5s cubic-bezier(0.2, 0.8, 0.3, 1) 1',
        pop: 'pop 0.45s cubic-bezier(0.2, 0.8, 0.3, 1) 1 both',
        bump: 'bump 0.4s ease-out 1',
        rise: 'rise 0.35s cubic-bezier(0.2, 0.8, 0.3, 1) 1 both',
        reveal: 'reveal 0.8s cubic-bezier(0.2, 0.8, 0.3, 1) 0.45s 1 both',
        fade: 'fade 0.25s ease-out 1 both',
      },
    },
  },
  plugins: [],
};
