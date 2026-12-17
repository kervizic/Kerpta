import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { MotionConfig } from 'motion/react'
import { startDeviceCache } from '@/lib/deviceCache'
import { queryClient } from '@/lib/query'
import { router } from '@/router'
import './index.css'

// Copie de l'appareil restauree avant le premier rendu (fluidite, B2.3).
startDeviceCache(queryClient)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Respecte le reglage systeme "reduire les animations" pour tout composant motion */}
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </MotionConfig>
  </StrictMode>
)
