import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/shared/Blocks'

export default function NotFoundPage() {
  return (
    <EmptyState
      icon={Compass}
      title="Page not found"
      description="The page you are looking for does not exist in this prototype."
      className="my-16"
      action={
        <Button asChild>
          <Link to="/">Back to home</Link>
        </Button>
      }
    />
  )
}
