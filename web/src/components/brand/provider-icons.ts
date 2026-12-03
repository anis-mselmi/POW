import type { IntegrationProvider } from '@/types'
import { FigmaIcon, GithubIcon, GitlabIcon, LinkedinIcon } from './BrandIcons'

export const PROVIDER_ICON: Record<IntegrationProvider, typeof GithubIcon> = {
  github: GithubIcon,
  gitlab: GitlabIcon,
  figma: FigmaIcon,
  linkedin: LinkedinIcon,
}
