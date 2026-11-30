"use client"

import type React from "react"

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

interface CreateOrganizationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}

export function CreateOrganizationDialog({ open, onOpenChange, onSuccess }: CreateOrganizationDialogProps) {
  const [title, setTitle] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setIsLoading(true)

    try {
      const db = createClient()

      // Get current user
      const {
        data: { user },
      } = await db.auth.getUser()

      if (!user) {
        setError("You must be logged in to create an organization")
        setIsLoading(false)
        return
      }

      // Create organization
      const { data: org, error: orgError } = await db
        .from("organizations")
        .insert({
          title,
          created_by: user.id,
        })
        .select()
        .single()

      if (orgError) {
        console.error("Organization creation error:", orgError)
        throw orgError
      }

      // Add creator as a member
      const { error: memberError } = await db.from("organization_members").insert({
        organization_id: org.id,
        user_id: user.id,
        role: "owner",
      })

      if (memberError) {
        console.error("Member insertion error:", memberError)
        throw memberError
      }

      // Reset form and close
      setTitle("")
      onSuccess()
    } catch (err: any) {
      console.error("Error creating organization:", err)
      setError(err.message || "Failed to create organization")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Create Organization</DialogTitle>
            <DialogDescription>Enter a title for your new organization. You can add members later.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="title">Organization Title</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="My Organization"
                required
                autoFocus
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading || !title.trim()}>
              {isLoading ? "Creating..." : "Create Organization"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
