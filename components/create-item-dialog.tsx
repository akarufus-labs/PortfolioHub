"use client"

import { useState } from "react"
import { createClient } from "@/lib/db/client"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

type Phase = {
  id: string
  title: string
  position: number
}

type CreateItemDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  portfolioId: string
  phases: Phase[]
  onItemCreated: () => void
}

export function CreateItemDialog({ open, onOpenChange, portfolioId, phases, onItemCreated }: CreateItemDialogProps) {
  const [title, setTitle] = useState("")
  const [phaseId, setPhaseId] = useState("")
  const [isCreating, setIsCreating] = useState(false)

  const handleCreate = async () => {
    if (!title.trim() || !phaseId) return

    setIsCreating(true)
    const db = createClient()

    const {
      data: { user },
    } = await db.auth.getUser()

    if (!user) return

    const { error } = await db.from("portfolio_items").insert({
      portfolio_id: portfolioId,
      phase_id: phaseId,
      title: title.trim(),
      created_by: user.id,
    })

    setIsCreating(false)

    if (error) {
      console.error("Error creating item:", error)
      alert("Failed to create item")
      return
    }

    setTitle("")
    setPhaseId("")
    onItemCreated()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Portfolio Item</DialogTitle>
          <DialogDescription>Add a new item to your portfolio</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              placeholder="Enter item title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="text-foreground"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phase">Phase</Label>
            <Select value={phaseId} onValueChange={setPhaseId}>
              <SelectTrigger id="phase">
                <SelectValue placeholder="Select a phase" />
              </SelectTrigger>
              <SelectContent>
                {phases.map((phase) => (
                  <SelectItem key={phase.id} value={phase.id}>
                    {phase.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={!title.trim() || !phaseId || isCreating}>
            {isCreating ? "Creating..." : "Create Item"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
