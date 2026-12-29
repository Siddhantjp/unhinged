import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// Relative base so the same build works at a domain root, in a sub-folder, or on any static host.
export default defineConfig({ base: './', plugins: [react()] })
