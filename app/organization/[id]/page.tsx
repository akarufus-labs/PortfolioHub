"use client"

import React from "react"
import { createClient } from "@/lib/db/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useRouter } from "next/navigation"
import { useEffect, useState, use } from "react"
import { ArrowLeft, Plus, FolderOpen } from "lucide-react"
import { CreatePortfolioDialog } from "@/components/create-portfolio-dialog"

type Organization = {
  id: string
  title: string
  created_at: string
  created_by: string
}

type Member = {
  id: string
  user_id: string
  role: string
}

type Portfolio = {
  id: string
  title: string
  created_at: string
  organization_id: string
}

export default function OrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const [organization, setOrganization] = useState<Organization | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [portfolios, setPortfolios] = useState<Portfolio[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showCreateDialog, setShowCreateDialog] = useState(false)

  const fetchPortfolios = async () => {
    const db = createClient()
    const { data, error } = await db
      .from("portfolios")
      .select("*")
      .eq("organization_id", id)
      .order("created_at", { ascending: false })

    if (!error && data) {
      setPortfolios(data)
    }
  }

  useEffect(() => {
    const fetchOrganization = async () => {
      const db = createClient()

      // Check auth
      const {
        data: { user },
      } = await db.auth.getUser()

      if (!user) {
        router.push("/")
        return
      }

      // Fetch organization
      const { data: orgData, error: orgError } = await db
        .from("organizations")
        .select("*")
        .eq("id", id)
        .single()

      if (orgError) {
        setError("Organization not found")
        setIsLoading(false)
        return
      }

      setOrganization(orgData)

      // Fetch members
      const { data: membersData, error: membersError } = await db
        .from("organization_members")
        .select("*")
        .eq("organization_id", id)

      if (!membersError) {
        setMembers(membersData || [])
      }

      await fetchPortfolios()

      setIsLoading(false)
    }

    fetchOrganization()
  }, [id, router])

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background to-secondary/20">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    )
  }

  if (error || !organization) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background to-secondary/20">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Error</CardTitle>
            <CardDescription>{error || "Organization not found"}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => router.push("/dashboard")}>Back to Dashboard</Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary/20">
      <header className="border-b border-border backdrop-blur-sm bg-background">
        <div className="container mx-auto flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => router.push("/dashboard")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <h1 className="text-2xl font-bold text-foreground">{organization.title}</h1>
          </div>
        </div>
      </header>

      <main className="container mx-auto p-6">
        <section className="mb-8">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h2 className="text-xl font-semibold text-foreground">Portfolios</h2>
              <p className="text-sm text-muted-foreground">Manage your organization&apos;s portfolios</p>
            </div>
            <Button onClick={() => setShowCreateDialog(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Create Portfolio
            </Button>
          </div>

          <div className="bg-muted rounded-lg border border-border p-6">
            {portfolios.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12">
                <FolderOpen className="mb-4 h-12 w-12 text-muted-foreground" />
                <h3 className="mb-2 text-lg font-medium text-foreground">No portfolios yet</h3>
                <p className="mb-4 text-sm text-muted-foreground">Create your first portfolio to get started</p>
                <Button onClick={() => setShowCreateDialog(true)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Create Portfolio
                </Button>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {portfolios.map((portfolio) => (
                  <Card
                    key={portfolio.id}
                    className="cursor-pointer transition-all hover:shadow-lg hover:border-primary text-primary-foreground bg-card border-border"
                    onClick={() => router.push(`/portfolio/${portfolio.id}`)}
                  >
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-card-foreground">
                        <FolderOpen className="h-5 w-5" />
                        {portfolio.title}
                      </CardTitle>
                      <CardDescription className="text-card-foreground">
                        Created {new Date(portfolio.created_at).toLocaleDateString()}
                      </CardDescription>
                    </CardHeader>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Existing organization info section */}
        <section>
          <h2 className="mb-4 text-xl font-semibold text-foreground">Organization Details</h2>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>Organization Info</CardTitle>
                <CardDescription>Details about this organization</CardDescription>
              </CardHeader>
              <CardContent>
                <dl className="space-y-2 text-sm">
                  <div>
                    <dt className="font-medium text-foreground">Created</dt>
                    <dd className="text-muted-foreground">{new Date(organization.created_at).toLocaleDateString()}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-foreground">Members</dt>
                    <dd className="text-muted-foreground">{members.length}</dd>
                  </div>
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Members</CardTitle>
                <CardDescription>Organization members</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {members.map((member) => (
                    <div
                      key={member.id}
                      className="flex items-center justify-between rounded-lg border border-border p-2"
                    >
                      <span className="text-sm text-muted-foreground">{member.user_id.slice(0, 8)}...</span>
                      <span className="rounded bg-secondary px-2 py-1 text-xs font-medium text-secondary-foreground">
                        {member.role}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Quick Actions</CardTitle>
                <CardDescription>Manage this organization</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <Button variant="outline" className="w-full justify-start bg-transparent">
                    Invite Members
                  </Button>
                  <Button variant="outline" className="w-full justify-start bg-transparent">
                    Settings
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>
      </main>

      <CreatePortfolioDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        organizationId={id}
        onSuccess={fetchPortfolios}
      />
    </div>
  )
}
