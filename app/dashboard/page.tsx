"use client"

import { createClient } from "@/lib/db/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LogoutButton } from "@/components/logout-button"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { Plus } from "lucide-react"
import { CreateOrganizationDialog } from "@/components/create-organization-dialog"

type Organization = {
  id: string
  title: string
  created_at: string
}

export default function DashboardPage() {
  const router = useRouter()
  const [user, setUser] = useState<any>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)

  useEffect(() => {
    const checkAuth = async () => {
      const db = createClient()
      const {
        data: { user },
      } = await db.auth.getUser()

      if (!user) {
        router.push("/")
      } else {
        setUser(user)
        await fetchOrganizations()
      }
      setIsLoading(false)
    }

    checkAuth()
  }, [router])

  // Organizations are scoped server-side to the ones the current user is a member of
  async function fetchOrganizations() {
    const db = createClient()
    const { data, error } = await db.from("organizations").select("id, title, created_at").order("created_at")

    if (error) {
      console.error("Error fetching organizations:", error)
    } else {
      setOrganizations(data || [])
    }
  }

  const handleOrganizationCreated = () => {
    if (user) {
      fetchOrganizations()
    }
    setIsCreateDialogOpen(false)
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background to-secondary/20">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    )
  }

  if (!user) {
    return null
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary/20">
      <header className="border-b border-border backdrop-blur-sm pt-3 bg-background">
        <div className="container mx-auto flex items-center justify-between px-6 py-4">
          <h1 className="text-2xl font-bold text-foreground">PortfolioHub</h1>
          <LogoutButton />
        </div>
      </header>

      <main className="container mx-auto p-6 pt-12">
        <div className="mb-8">
          <h2 className="text-3xl font-bold tracking-tight text-foreground">Welcome back!</h2>
          <p className="mt-2 text-muted-foreground">
            You&apos;re logged in as <span className="font-medium">{user.email}</span>
          </p>
        </div>

        <div className="mb-8">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h3 className="text-xl font-semibold text-foreground">my Organizations</h3>
              <p className="text-sm text-muted-foreground">Manage your organizations</p>
            </div>
            <Button onClick={() => setIsCreateDialogOpen(true)} className="gap-2">
              <Plus className="h-4 w-4" />
              Create Organization
            </Button>
          </div>

          <div className="space-y-6">
            <div className="rounded-lg border border-border p-6 bg-muted">
              {organizations.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12">
                  <p className="mb-4 text-muted-foreground">No organizations yet</p>
                  <Button onClick={() => setIsCreateDialogOpen(true)} variant="outline" className="gap-2">
                    <Plus className="h-4 w-4" />
                    Create your first organization
                  </Button>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {organizations.map((org) => (
                    <Card
                      key={org.id}
                      className="cursor-pointer transition-all hover:shadow-lg hover:border-primary bg-card text-card-foreground border-border"
                      onClick={() => router.push(`/organization/${org.id}`)}
                    >
                      <CardHeader>
                        <CardTitle className="text-xl text-card-foreground">{org.title}</CardTitle>
                        <CardDescription className="text-card-foreground">
                          Created {new Date(org.created_at).toLocaleDateString()}
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm text-card-foreground">Click to view organization details</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {isCreateDialogOpen && (
        <CreateOrganizationDialog
          open={isCreateDialogOpen}
          onOpenChange={setIsCreateDialogOpen}
          onSuccess={handleOrganizationCreated}
        />
      )}
    </div>
  )
}
