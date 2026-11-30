"use client"

import React from "react"

import { createClient } from "@/lib/db/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useRouter } from "next/navigation"
import { useEffect, useState, use } from "react"
import { ArrowLeft, Settings, Plus } from "lucide-react"
import { CreateItemDialog } from "@/components/create-item-dialog"

type Portfolio = {
  id: string
  title: string
  organization_id: string
  created_at: string
  created_by: string
}

type Organization = {
  id: string
  title: string
}

type Phase = {
  id: string
  title: string
  position: number
}

type PortfolioItem = {
  id: string
  title: string
  phase_id: string
  created_at: string
}

export default function PortfolioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null)
  const [organization, setOrganization] = useState<Organization | null>(null)
  const [phases, setPhases] = useState<Phase[]>([])
  const [items, setItems] = useState<PortfolioItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const [draggedItem, setDraggedItem] = useState<PortfolioItem | null>(null)

  const fetchData = async () => {
    const db = createClient()

    try {
      const {
        data: { user },
      } = await db.auth.getUser()

      if (!user) {
        router.push("/")
        return
      }

      const { data: portfolioData, error: portfolioError } = await db
        .from("portfolios")
        .select("*")
        .eq("id", id)
        .single()

      if (portfolioError) {
        setError("Portfolio not found")
        setIsLoading(false)
        return
      }

      setPortfolio(portfolioData)

      const [orgResult, phasesResult, itemsResult] = await Promise.allSettled([
        db.from("organizations").select("id, title").eq("id", portfolioData.organization_id).single(),
        db.from("phases").select("*").eq("portfolio_id", id).order("position"),
        db
          .from("portfolio_items")
          .select("*")
          .eq("portfolio_id", id)
          .order("created_at", { ascending: false }),
      ])

      if (orgResult.status === "fulfilled" && orgResult.value.data) {
        setOrganization(orgResult.value.data)
      } else if (orgResult.status === "rejected") {
        console.error("Error fetching organization:", orgResult.reason)
      }

      if (phasesResult.status === "fulfilled" && phasesResult.value.data) {
        setPhases(phasesResult.value.data)
      } else if (phasesResult.status === "rejected") {
        console.error("Error fetching phases:", phasesResult.reason)
      }

      if (itemsResult.status === "fulfilled" && itemsResult.value.data) {
        setItems(itemsResult.value.data)
      } else if (itemsResult.status === "rejected") {
        console.error("Error fetching items:", itemsResult.reason)
      }

      setIsLoading(false)
    } catch (error) {
      console.error("Error in fetchData:", error)
      setError("Failed to load portfolio data")
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [id, router])

  const handleItemCreated = () => {
    setShowCreateDialog(false)
    fetchData()
  }

  const getItemsForPhase = (phaseId: string) => {
    return items.filter((item) => item.phase_id === phaseId)
  }

  const handleDragStart = (e: React.DragEvent, item: PortfolioItem) => {
    setDraggedItem(item)
    e.dataTransfer.effectAllowed = "move"
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
  }

  const handleDrop = async (e: React.DragEvent, targetPhaseId: string) => {
    e.preventDefault()

    if (!draggedItem || draggedItem.phase_id === targetPhaseId) {
      setDraggedItem(null)
      return
    }

    // Update item phase in database
    const db = createClient()
    const { error: updateError } = await db
      .from("portfolio_items")
      .update({ phase_id: targetPhaseId })
      .eq("id", draggedItem.id)

    if (updateError) {
      console.error("Error updating item phase:", updateError)
      setDraggedItem(null)
      return
    }

    // Update local state
    setItems((prevItems) =>
      prevItems.map((item) => (item.id === draggedItem.id ? { ...item, phase_id: targetPhaseId } : item)),
    )

    setDraggedItem(null)
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background to-secondary/20">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    )
  }

  if (error || !portfolio) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background to-secondary/20">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Error</CardTitle>
            <CardDescription>{error || "Portfolio not found"}</CardDescription>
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
            <Button
              variant="ghost"
              size="icon"
              onClick={() => router.push(`/organization/${portfolio.organization_id}`)}
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground">{portfolio.title}</h1>
              {organization && <p className="text-sm text-muted-foreground">{organization.title}</p>}
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => router.push(`/portfolio/${portfolio.id}/admin`)} className="gap-2">
              <Settings className="h-4 w-4" />
              Admin
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto p-6">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-foreground">Portfolio Overview</h2>
            <p className="text-sm text-muted-foreground">Manage your portfolio items across phases</p>
          </div>
          <Button onClick={() => setShowCreateDialog(true)} className="gap-2">
            <Plus className="h-4 w-4" />
            New Item
          </Button>
        </div>

        {phases.length === 0 ? (
          <div className="bg-muted/50 rounded-lg border border-border p-6">
            <div className="flex flex-col items-center justify-center py-12">
              <h3 className="mb-2 text-lg font-medium text-foreground">No Phases Yet</h3>
              <p className="text-sm text-muted-foreground">
                Create phases in the admin panel to organize your portfolio items.
              </p>
              <Button onClick={() => router.push(`/portfolio/${portfolio.id}/admin`)}>Go to Admin</Button>
            </div>
          </div>
        ) : (
          <div className="flex gap-4 overflow-x-auto pb-4">
            {phases.map((phase) => (
              <div
                key={phase.id}
                className="flex-shrink-0 w-80"
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, phase.id)}
              >
                <div className="h-full bg-secondary rounded-lg border border-border">
                  <div className="p-4 pb-3 border-b border-border bg-muted">
                    <h3 className="text-lg font-semibold text-foreground">{phase.title}</h3>
                    <p className="text-sm text-muted-foreground">{getItemsForPhase(phase.id).length} items</p>
                  </div>
                  <div className="p-4 space-y-2 min-h-[200px] bg-muted">
                    {getItemsForPhase(phase.id).map((item) => (
                      <Card
                        key={item.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, item)}
                        className={`cursor-move transition-all hover:shadow-md hover:border-primary bg-card border-border`}
                        onClick={() => router.push(`/portfolio-item/${item.id}`)}
                      >
                        <CardContent className="p-4">
                          <h4 className="text-sm font-medium text-card-foreground">{item.title}</h4>
                          <p className="text-xs text-card-foreground">
                            {new Date(item.created_at).toLocaleDateString()}
                          </p>
                        </CardContent>
                      </Card>
                    ))}
                    {getItemsForPhase(phase.id).length === 0 && (
                      <div className="text-center py-8 text-sm text-muted-foreground">No items in this phase</div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <CreateItemDialog
        open={showCreateDialog}
        onOpenChange={setShowCreateDialog}
        portfolioId={portfolio.id}
        phases={phases}
        onItemCreated={handleItemCreated}
      />
    </div>
  )
}
