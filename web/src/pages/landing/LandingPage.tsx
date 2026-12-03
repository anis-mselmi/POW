import { LandingHero } from './LandingHero'
import {
  Audiences,
  CertificatesAndRecruitment,
  CtaAndFooter,
  FaqSection,
  HowItWorks,
  IntegrationsConcept,
  MarketplacePreview,
  Problems,
  QualificationAndReview,
} from './LandingSections'

export default function LandingPage() {
  return (
    <main>
      <LandingHero />
      <HowItWorks />
      <Problems />
      <Audiences />
      <MarketplacePreview />
      <QualificationAndReview />
      <IntegrationsConcept />
      <CertificatesAndRecruitment />
      <FaqSection />
      <CtaAndFooter />
    </main>
  )
}
