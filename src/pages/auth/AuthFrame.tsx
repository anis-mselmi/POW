import type { ReactNode } from 'react'
import { motion } from 'motion/react'

export function AuthFrame({ title, subtitle, children, wide = false }: { title: string; subtitle?: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className="relative">
      <div className="ruled absolute inset-x-0 top-0 h-80 opacity-70 [mask-image:linear-gradient(to_bottom,black,transparent)]" aria-hidden />
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className={`relative mx-auto px-4 py-12 ${wide ? 'max-w-5xl' : 'max-w-md'}`}
      >
        <div className="mb-6 text-center">
          <h1 className="text-4xl font-extrabold tracking-[-0.035em]">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {children}
      </motion.div>
    </div>
  )
}
