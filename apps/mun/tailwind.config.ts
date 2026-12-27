import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

export default {
	content: [
		"./src/**/*.{ts,tsx}",
	],
	prefix: "",
	theme: {
		container: {
			center: true,
			padding: '2rem',
			screens: {
				'2xl': '1400px'
			}
		},
		extend: {
			screens: {
				'xs': '480px',
			},
			colors: {
				border: 'hsl(var(--border))',
				input: 'hsl(var(--input))',
				ring: 'hsl(var(--ring))',
				background: 'hsl(var(--background))',
				foreground: 'hsl(var(--foreground))',
				primary: {
					DEFAULT: 'hsl(var(--primary))',
					foreground: 'hsl(var(--primary-foreground))'
				},
				secondary: {
					DEFAULT: 'hsl(var(--secondary))',
					foreground: 'hsl(var(--secondary-foreground))'
				},
				destructive: {
					DEFAULT: 'hsl(var(--destructive))',
					foreground: 'hsl(var(--destructive-foreground))'
				},
				muted: {
					DEFAULT: 'hsl(var(--muted))',
					foreground: 'hsl(var(--muted-foreground))'
				},
				accent: {
					DEFAULT: 'hsl(var(--accent))',
					foreground: 'hsl(var(--accent-foreground))'
				},
				popover: {
					DEFAULT: 'hsl(var(--popover))',
					foreground: 'hsl(var(--popover-foreground))'
				},
				card: {
					DEFAULT: 'hsl(var(--card))',
					foreground: 'hsl(var(--card-foreground))'
				},
				// Admin panel accent: one calm, slightly muted blue for every action,
				// link and selection (white text passes contrast from 600 up).
				panel: {
					50: '#f3f6fb',
					100: '#e5ebf5',
					200: '#cad6ea',
					300: '#a5b8d8',
					400: '#7b94c2',
					500: '#5a76ab',
					600: '#445f93',
					700: '#384e7a',
					800: '#2f4164',
					900: '#283652',
					950: '#1a2336',
				},
				// New MUN specific colors - elegant, diplomatic palette
				// Vibe Turon brand (logo files in public/vibe): deep Turon blue #011F5C + violet #6741D9
				// (the brighter #013399 clashed with the violet, so Vibe uses the deep shade).
				'vibe-navy': {
					DEFAULT: '#011F5C',
					50: '#eef3fc',
					100: '#dce6f9',
					600: '#013399',
					700: '#011F5C',
					800: '#011A4E',
					900: '#001644',
				},
				'vibe-violet': {
					DEFAULT: '#6741D9',
					50: '#f5f1ff',
					100: '#ece5fe',
					200: '#d9cbfd',
					300: '#b197fc',
					600: '#6741d9',
					700: '#5532bd',
				},
				// Turon Debate brand (logo files in public/debate): blue #013399, maroon #800032.
				'debate-blue': {
					DEFAULT: '#013399',
					50: '#eef3fc',
					100: '#dce6f9',
					200: '#b9cdf2',
					300: '#8aa9e6',
					400: '#4f78d1',
					500: '#1a4bb5',
					600: '#013399',
					700: '#01297a',
					800: '#011f5c',
					900: '#001644',
					950: '#000d2b',
				},
				// Delegate dashboard + chair site ("desk"): light working surface, Turon blue shell,
				// gold only as a fill behind navy text (the speaker's placard, "live").
				desk: {
					paper: '#F3F6FB',
					card: '#FFFFFF',
					line: '#D8E0EC',
					'line-strong': '#B7C4D9',
					ink: '#0D1E4A',
					ink2: '#2C3D66',
					muted: '#42557E',
					navy: '#013399',
					'navy-mid': '#0E41A5',
					deep: '#001644',
					gold: '#F6A81C',
					'gold-ink': '#8A5A00',
					'gold-wash': '#FFF4DC',
					pass: '#17663F',
					'pass-wash': '#E5F3EB',
					fail: '#A61B29',
					'fail-wash': '#FBEAEC',
					wash: '#E8EEF8',
				},
				'debate-maroon': {
					DEFAULT: '#800032',
					50: '#fdf0f4',
					100: '#fadde6',
					200: '#f2b6c8',
					300: '#e680a0',
					400: '#c9466f',
					500: '#a8164a',
					600: '#800032',
					700: '#6a0029',
					800: '#540021',
					900: '#3d0018',
				},
				diplomatic: {
					50: '#eef3fc',
					100: '#dce6f9',
					200: '#b3c7ee',
					300: '#86a3df',
					400: '#4f75c8',
					500: '#1f4fb0',
					600: '#013399', // Turon blue
					700: '#012a7d',
					800: '#001f60',
					900: '#001644',
					950: '#000d2b',
				},
				// Updated gold palette with #f7a31c as the primary gold color
				gold: {
					50: '#fef9eb',
					100: '#fdf2d6',
					200: '#fbe5ad',
					300: '#fad485',
					400: '#f6a81c', // Turon gold
					500: '#e68a0c',
					600: '#c26a09',
					700: '#9c4d0c',
					800: '#7e3d10',
					900: '#683410',
					950: '#3c1a06',
				},
				neutral: {
					50: '#f8f9fb',
					100: '#f0f2f6',
					200: '#e3e7ed',
					300: '#cdd5e0',
					400: '#b3bece',
					// 500-900 are text colours: each passes WCAG AA (4.5:1) on white and neutral-50.
					500: '#66728c',
					600: '#556079',
					700: '#454f66',
					800: '#374052',
					900: '#2b3342',
					950: '#2d333e',
				},
			},
			fontFamily: {
				// Simplified font setup for a more professional look
				sans: ['Inter', 'system-ui', 'sans-serif'],
				display: ['Inter', 'system-ui', 'sans-serif'],
				mono: ['Roboto Mono', 'monospace'],
				// Wide grotesque close to the Turon Debate wordmark (loaded on debate pages only).
				debate: ['Archivo', 'Inter', 'system-ui', 'sans-serif'],
				// Vibe Turon headings (loaded on Vibe Turon pages only), same face as the turon.one hub.
				vibe: ['Unbounded', 'Unbounded Fallback', 'Inter', 'system-ui', 'sans-serif'],
				// Dashboard + chair site headings and the session timer (the hub's display face).
				desk: ['Unbounded', 'Unbounded Fallback', 'Inter', 'system-ui', 'sans-serif'],
			},
			borderRadius: {
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			keyframes: {
				"fade-in": {
					"0%": {
						opacity: "0",
						transform: "translateY(10px)"
					},
					"100%": {
						opacity: "1",
						transform: "translateY(0)"
					}
				},
				"fade-out": {
					"0%": {
						opacity: "1",
						transform: "translateY(0)"
					},
					"100%": {
						opacity: "0",
						transform: "translateY(10px)"
					}
				},
				"scale-in": {
					"0%": {
						transform: "scale(0.95)",
						opacity: "0"
					},
					"100%": {
						transform: "scale(1)",
						opacity: "1"
					}
				},
				"slide-in-right": {
					"0%": { transform: "translateX(100%)" },
					"100%": { transform: "translateX(0)" }
				},
				"slide-in-bottom": {
					"0%": { transform: "translateY(100%)" },
					"100%": { transform: "translateY(0)" }
				},
				"float": {
					"0%, 100%": { transform: "translateY(0)" },
					"50%": { transform: "translateY(-5px)" }
				},
			},
			animation: {
				"fade-in": "fade-in 0.3s ease-out",
				"fade-out": "fade-out 0.3s ease-out",
				"scale-in": "scale-in 0.2s ease-out",
				"slide-in-right": "slide-in-right 0.3s ease-out",
				"slide-in-bottom": "slide-in-bottom 0.5s ease-out",
				"float": "float 3s ease-in-out infinite",
			},
			backgroundImage: {
				'hero-pattern': "url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTQ0MCIgaGVpZ2h0PSI3OTAiIHZpZXdCb3g9IjAgMCAxNDQwIDc5MCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZyBmaWxsPSJub25lIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiIG9wYWNpdHk9IjAuMiI+PHBhdGggZD0iTTE0NDAgMFYxSDBodjc4OWgxNDQwaC0xVjBIMCIgc3Ryb2tlPSJ1cmwoI3BhaW50MF9saW5lYXIpIiBzdHJva2Utd2lkdGg9IjEiLz48cGF0aCBkPSJNMCAzOTVoMTQ0MCIgc3Ryb2tlPSJ1cmwoI3BhaW50MV9saW5lYXIpIiBzdHJva2Utd2lkdGg9IjEiLz48L2c+PGRlZnM+PGxpbmVhckdyYWRpZW50IGlkPSJwYWludDBfbGluZWFyIiB4MT0iMTQ0MCIgeTE9IjM5NSIgeDI9IjAiIHkyPSIzOTUiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj48c3RvcCBzdG9wLWNvbG9yPSIjNDk2N0FCIiBzdG9wLW9wYWNpdHk9IjAiLz48c3RvcCBvZmZzZXQ9IjAuNSIgc3RvcC1jb2xvcj0iIzQ5NjdBQiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzQ5NjdBQiIgc3RvcC1vcGFjaXR5PSIwIi8+PC9saW5lYXJHcmFkaWVudD48bGluZWFyR3JhZGllbnQgaWQ9InBhaW50MV9saW5lYXIiIHgxPSIwIiB5MT0iMzk1LjUiIHgyPSIxNDQwIiB5Mj0iMzk1LjUiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj48c3RvcCBzdG9wLWNvbG9yPSIjMzczRjYxIiBzdG9wLW9wYWNpdHk9IjAiLz48c3RvcCBvZmZzZXQ9IjAuNSIgc3RvcC1jb2xvcj0iIzM3M0Y2MSIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzM3M0Y2MSIgc3RvcC1vcGFjaXR5PSIwIi8+PC9saW5lYXJHcmFkaWVudD48L2RlZnM+PC9zdmc+')",
				'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
				'gradient-conic': 'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
			},
			boxShadow: {
				'smooth': '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)',
				'elegant': '0 4px 20px rgba(0, 0, 0, 0.08)',
				'subtle': '0 2px 8px rgba(13, 10, 44, 0.06)',
				'glow': '0 0 15px rgba(79, 102, 155, 0.2)',
				'gold': '0 4px 20px rgba(208, 150, 50, 0.15)',
			},
		}
	},
	plugins: [tailwindcssAnimate],
} satisfies Config;
