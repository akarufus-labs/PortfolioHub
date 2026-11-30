"use client"

import React from "react"
import { createClient } from "@/lib/db/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Checkbox } from "@/components/ui/checkbox"
import { useRouter } from "next/navigation"
import { useEffect, useState, use } from "react"
import { ArrowLeft, Save, Pencil, Check, X, CalendarIcon } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import { format } from "date-fns"
import RoadmapPlanner from "@/components/roadmap-planner"
import ControllingView from "@/components/controlling-view"
import { saveStakeholderFteCost } from "@/lib/stakeholder-fte-cost"

type PortfolioItem = {
  id: string
  title: string
  phase_id: string
  portfolio_id: string
  created_at: string
  created_by: string
}

type Phase = {
  id: string
  title: string
}

type Portfolio = {
  id: string
  title: string
}

type DatasetContainer = {
  id: string
  title: string
  parent_id: string | null
  position: number
}

type DatasetField = {
  id: string
  container_id: string
  title: string
  field_type: string
  options_config: {
    picklist?: string[]
    allow_multiple?: boolean
    values?: string[]
    selection_type?: string
    role_id?: string
  } | null
  position: number
}

type DatasetValue = {
  field_id: string
  value: any
}

type Stakeholder = {
  id: string
  name: string
  email: string
  type: "internal" | "external"
  fte_cost_per_year: number | null
  portfolio_item_id: string
  created_at: string
}

type Role = {
  id: string
  title: string
  category: string
  classification: string // Added classification field to Role type
}

type StakeholderWithRoles = Stakeholder & {
  roles: Role[]
}

type StakeholderForm = {
  name: string
  email: string
  type: "internal" | "external"
  fteCostPerYear: string
  roleIds: string[]
}

const EMPTY_STAKEHOLDER_FORM: StakeholderForm = {
  name: "",
  email: "",
  type: "internal",
  fteCostPerYear: "",
  roleIds: [],
}

const parseFteCost = (value: string): number | null => {
  const parsed = parseFloat(value)
  return isNaN(parsed) ? null : parsed
}

const formatFteCost = (value: number | null) =>
  value == null
    ? "No FTE cost set"
    : `${new Intl.NumberFormat("en-US", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(value)} / FTE / year`

export default function PortfolioItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const { toast } = useToast()
  const [item, setItem] = useState<PortfolioItem | null>(null)
  const [phase, setPhase] = useState<Phase | null>(null)
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null)
  const [containers, setContainers] = useState<DatasetContainer[]>([])
  const [fields, setFields] = useState<DatasetField[]>([])
  const [values, setValues] = useState<Record<string, any>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [editedTitle, setEditedTitle] = useState("")
  const [stakeholders, setStakeholders] = useState<StakeholderWithRoles[]>([])
  const [roles, setRoles] = useState<Role[]>([])
  const [isCreatingStakeholder, setIsCreatingStakeholder] = useState(false)
  const [editingStakeholder, setEditingStakeholder] = useState<string | null>(null)
  const [stakeholderForm, setStakeholderForm] = useState(EMPTY_STAKEHOLDER_FORM)

  useEffect(() => {
    const fetchData = async () => {
      try {
        const db = createClient()

        // Check auth
        const {
          data: { user },
        } = await db.auth.getUser()

        if (!user) {
          router.push("/")
          return
        }

        // Fetch item
        const { data: itemData, error: itemError } = await db
          .from("portfolio_items")
          .select("*")
          .eq("id", id)
          .single()

        if (itemError) {
          console.error("Error fetching item:", itemError)
          setError("Item not found")
          setIsLoading(false)
          return
        }

        setItem(itemData)

        const results = await Promise.allSettled([
          db.from("phases").select("id, title").eq("id", itemData.phase_id).single(),
          db.from("portfolios").select("id, title").eq("id", itemData.portfolio_id).single(),
          db.from("dataset_containers").select("*").eq("portfolio_id", itemData.portfolio_id).order("position"),
          db.from("roles").select("*").eq("portfolio_id", itemData.portfolio_id).order("title"),
          db.from("stakeholders").select("*").eq("portfolio_item_id", itemData.id).order("name"),
        ])

        const [phaseResult, portfolioResult, containersResult, rolesResult, stakeholdersResult] = results

        if (phaseResult.status === "fulfilled" && phaseResult.value.data) {
          setPhase(phaseResult.value.data)
        }
        if (portfolioResult.status === "fulfilled" && portfolioResult.value.data) {
          setPortfolio(portfolioResult.value.data)
        }
        if (containersResult.status === "fulfilled" && containersResult.value.data) {
          setContainers(containersResult.value.data)
        }
        if (rolesResult.status === "fulfilled" && rolesResult.value.data) {
          setRoles(rolesResult.value.data)
        }

        // Fetch fields and values in parallel
        const containerIds =
          containersResult.status === "fulfilled" ? containersResult.value.data?.map((c: DatasetContainer) => c.id) || [] : []
        if (containerIds.length > 0) {
          const fieldsValuesResults = await Promise.allSettled([
            db.from("dataset_fields").select("*").in("container_id", containerIds).order("position"),
            db.from("dataset_values").select("field_id, value").eq("portfolio_item_id", id),
          ])

          const [fieldsResult, valuesResult] = fieldsValuesResults

          if (fieldsResult.status === "fulfilled" && fieldsResult.value.data) {
            // Fetch phase mappings for all fields
            const fieldIds = fieldsResult.value.data.map((f: DatasetField) => f.id)
            const { data: allPhaseMappings } = await db
              .from("field_phase_mappings")
              .select("field_id, phase_id")
              .in("field_id", fieldIds)

            // Create a map of field_id to array of phase_ids
            const fieldPhaseMap = new Map<string, string[]>()
            allPhaseMappings?.forEach((mapping: { field_id: string; phase_id: string }) => {
              if (!fieldPhaseMap.has(mapping.field_id)) {
                fieldPhaseMap.set(mapping.field_id, [])
              }
              fieldPhaseMap.get(mapping.field_id)?.push(mapping.phase_id)
            })

            // Filter fields based on phase mappings
            const filteredFields = fieldsResult.value.data.filter((field: DatasetField) => {
              const fieldPhases = fieldPhaseMap.get(field.id)
              if (!fieldPhases || fieldPhases.length === 0) return true
              return fieldPhases.includes(itemData.phase_id)
            })

            setFields(filteredFields)
          }

          if (valuesResult.status === "fulfilled" && valuesResult.value.data) {
            const valuesMap: Record<string, any> = {}
            valuesResult.value.data.forEach((v: DatasetValue) => {
              valuesMap[v.field_id] = v.value
            })
            setValues(valuesMap)
          }
        }

        if (
          stakeholdersResult.status === "fulfilled" &&
          stakeholdersResult.value.data &&
          rolesResult.status === "fulfilled" &&
          rolesResult.value.data
        ) {
          const stakeholdersData = stakeholdersResult.value.data
          const rolesData = rolesResult.value.data
          const stakeholderIds = stakeholdersData.map((s: Stakeholder) => s.id)

          // Fetch all stakeholder roles in one query
          const { data: allStakeholderRoles } = await db
            .from("stakeholder_roles")
            .select("stakeholder_id, role_id")
            .in("stakeholder_id", stakeholderIds)

          // Map stakeholder roles
          const stakeholderRolesMap = new Map<string, string[]>()
          allStakeholderRoles?.forEach((sr: { stakeholder_id: string; role_id: string }) => {
            if (!stakeholderRolesMap.has(sr.stakeholder_id)) {
              stakeholderRolesMap.set(sr.stakeholder_id, [])
            }
            stakeholderRolesMap.get(sr.stakeholder_id)?.push(sr.role_id)
          })

          // Build stakeholders with roles
          const stakeholdersWithRoles = stakeholdersData.map((stakeholder: Stakeholder) => {
            const roleIds = stakeholderRolesMap.get(stakeholder.id) || []
            const stakeholderRolesList = rolesData?.filter((r: Role) => roleIds.includes(r.id)) || []
            return {
              ...stakeholder,
              roles: stakeholderRolesList,
            }
          })

          setStakeholders(stakeholdersWithRoles)
        }

        setIsLoading(false)
      } catch (error) {
        console.error("Error in fetchData:", error)
        setError("Failed to load portfolio item")
        setIsLoading(false)
      }
    }

    fetchData()
  }, [id, router])

  const fetchStakeholders = async () => {
    if (!item) return

    const db = createClient()

    const { data: rolesData } = await db
      .from("roles")
      .select("*")
      .eq("portfolio_id", item.portfolio_id)
      .order("title")

    const { data: stakeholdersData } = await db
      .from("stakeholders")
      .select("*")
      .eq("portfolio_item_id", item.id)
      .order("name")

    if (stakeholdersData && rolesData) {
      // Fetch roles for each stakeholder
      const stakeholdersWithRoles = await Promise.all(
        stakeholdersData.map(async (stakeholder: Stakeholder) => {
          const { data: stakeholderRoles } = await db
            .from("stakeholder_roles")
            .select("role_id")
            .eq("stakeholder_id", stakeholder.id)

          const roleIds = stakeholderRoles?.map((sr: { role_id: string }) => sr.role_id) || []
          const stakeholderRolesList = rolesData?.filter((r: Role) => roleIds.includes(r.id)) || []

          return {
            ...stakeholder,
            roles: stakeholderRolesList,
          }
        }),
      )

      setStakeholders(stakeholdersWithRoles)
    }
  }

  const handleFieldChange = (fieldId: string, value: any) => {
    setValues((prev) => ({
      ...prev,
      [fieldId]: value,
    }))
  }

  const handleSave = async () => {
    if (!item) return

    setIsSaving(true)
    const db = createClient()

    const {
      data: { user },
    } = await db.auth.getUser()

    if (!user) {
      toast({
        title: "Error",
        description: "You must be logged in to save",
        variant: "destructive",
      })
      setIsSaving(false)
      return
    }

    try {
      // Delete existing values and insert new ones
      await db.from("dataset_values").delete().eq("portfolio_item_id", item.id)

      // Insert new values
      const valuesToInsert = Object.entries(values)
        .filter(([_, value]) => value !== undefined && value !== null && value !== "")
        .map(([fieldId, value]) => ({
          portfolio_item_id: item.id,
          field_id: fieldId,
          value: value,
          created_by: user.id,
        }))

      if (valuesToInsert.length > 0) {
        const { error } = await db.from("dataset_values").insert(valuesToInsert)

        if (error) throw error
      }

      toast({
        title: "Success",
        description: "Dataset saved successfully",
      })
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to save dataset",
        variant: "destructive",
      })
    } finally {
      setIsSaving(false)
    }
  }

  const handleTitleSave = async () => {
    if (!item || !editedTitle.trim()) return

    const db = createClient()

    const { error } = await db.from("portfolio_items").update({ title: editedTitle.trim() }).eq("id", item.id)

    if (error) {
      toast({
        title: "Error",
        description: "Failed to update title",
        variant: "destructive",
      })
      return
    }

    setItem({ ...item, title: editedTitle.trim() })
    setIsEditingTitle(false)
    toast({
      title: "Success",
      description: "Title updated successfully",
    })
  }

  const handleTitleEdit = () => {
    if (item) {
      setEditedTitle(item.title)
      setIsEditingTitle(true)
    }
  }

  const handleTitleCancel = () => {
    setIsEditingTitle(false)
    setEditedTitle("")
  }

  const renderField = (field: DatasetField) => {
    const value = values[field.id]

    switch (field.field_type) {
      case "single_line_text":
        return (
          <div key={field.id} className="space-y-2">
            <Label htmlFor={field.id} className="text-foreground font-bold">
              {field.title}
            </Label>
            <Input
              id={field.id}
              value={value || ""}
              onChange={(e) => handleFieldChange(field.id, e.target.value)}
              placeholder={`Enter ${field.title.toLowerCase()}`}
              className="text-foreground"
            />
          </div>
        )

      case "multi_line_text":
        return (
          <div key={field.id} className="space-y-2">
            <Label htmlFor={field.id} className="text-foreground font-bold">
              {field.title}
            </Label>
            <Textarea
              id={field.id}
              value={value || ""}
              onChange={(e) => handleFieldChange(field.id, e.target.value)}
              placeholder={`Enter ${field.title.toLowerCase()}`}
              rows={4}
              className="text-foreground border-primary/20 shadow-none bg-secondary"
            />
          </div>
        )

      case "number":
        return (
          <div key={field.id} className="space-y-2">
            <Label htmlFor={field.id} className="text-foreground font-bold">
              {field.title}
            </Label>
            <Input
              id={field.id}
              type="number"
              value={value || ""}
              onChange={(e) => handleFieldChange(field.id, e.target.value)}
              placeholder={`Enter ${field.title.toLowerCase()}`}
              className="text-foreground border-primary/20 bg-primary-foreground"
            />
          </div>
        )

      case "date":
        const dateValue = value ? new Date(value) : undefined
        return (
          <div key={field.id} className="space-y-2">
            <Label htmlFor={field.id} className="text-foreground font-bold">
              {field.title}
            </Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className="w-full justify-start text-left font-normal text-foreground border-primary/20 bg-secondary hover:bg-primary-foreground"
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {dateValue ? format(dateValue, "PPP") : <span>Pick a date</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0 " align="start">
                <Calendar
                  mode="single"
                  selected={dateValue}
                  onSelect={(date) => handleFieldChange(field.id, date ? date.toISOString() : null)}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
        )

      case "options":
        const config = field.options_config as any
        const picklist = config?.values || config?.picklist || []
        const allowMultiple = config?.selection_type === "multiple" || config?.allow_multiple || false

        if (allowMultiple) {
          const selectedValues = Array.isArray(value) ? value : []
          return (
            <div key={field.id} className="space-y-2">
              <Label className="text-foreground font-bold">{field.title}</Label>
              <div className="space-y-2 grid gap-3 border rounded-lg px-3 py-3 border-primary/20 bg-secondary">
                {picklist.map((option: string) => (
                  <div key={option} className="flex items-center space-x-2">
                    <Checkbox
                      id={`${field.id}-${option}`}
                      checked={selectedValues.includes(option)}
                      onCheckedChange={(checked) => {
                        if (checked) {
                          handleFieldChange(field.id, [...selectedValues, option])
                        } else {
                          handleFieldChange(
                            field.id,
                            selectedValues.filter((v) => v !== option),
                          )
                        }
                      }}
                    />
                    <Label htmlFor={`${field.id}-${option}`} className="text-foreground font-normal cursor-pointer">
                      {option}
                    </Label>
                  </div>
                ))}
              </div>
            </div>
          )
        } else {
          return (
            <div key={field.id} className="space-y-2">
              <Label className="text-foreground font-bold">{field.title}</Label>
              <RadioGroup value={value || ""} onValueChange={(val) => handleFieldChange(field.id, val)}>
                {picklist.map((option: string) => (
                  <div key={option} className="flex items-center space-x-2">
                    <RadioGroupItem value={option} id={`${field.id}-${option}`} />
                    <Label htmlFor={`${field.id}-${option}`} className="text-foreground font-normal cursor-pointer">
                      {option}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </div>
          )
        }

      case "role":
        const roleConfig = field.options_config as any
        const roleId = roleConfig?.role_id
        const role = roles.find((r) => r.id === roleId)

        // Find stakeholder with this role
        const stakeholderWithRole = stakeholders.find((s) => s.roles.some((r) => r.id === roleId))
        const currentStakeholderId = value || stakeholderWithRole?.id || ""

        return (
          <div key={field.id} className="space-y-2">
            <Label htmlFor={field.id} className="text-foreground font-bold">
              {field.title}
              {role && (
                <span className="ml-2 text-xs px-2 py-1 rounded bg-primary text-primary-foreground font-normal">
                  {role.title}
                </span>
              )}
            </Label>
            {stakeholders.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No stakeholders available. Add stakeholders in the Stakeholders tab first.
              </p>
            ) : (
              <Select
                value={currentStakeholderId}
                onValueChange={async (stakeholderId) => {
                  handleFieldChange(field.id, stakeholderId)

                  if (stakeholderId && roleId && role && item) {
                    const db = createClient()

                    // Check if this is a Single Person role
                    const isSinglePerson = role.classification?.toLowerCase() === "singleperson"

                    if (isSinglePerson) {
                      // Remove this role from all OTHER stakeholders in the portfolio item
                      const { data: otherStakeholders } = await db
                        .from("stakeholders")
                        .select("id")
                        .eq("portfolio_item_id", item.id)
                        .neq("id", stakeholderId)

                      if (otherStakeholders && otherStakeholders.length > 0) {
                        const otherStakeholderIds = otherStakeholders.map((s: { id: string }) => s.id)

                        // Remove the Single Person role from other stakeholders
                        await db
                          .from("stakeholder_roles")
                          .delete()
                          .eq("role_id", roleId)
                          .in("stakeholder_id", otherStakeholderIds)

                        // Update local state
                        setStakeholders(
                          stakeholders.map((s) =>
                            otherStakeholderIds.includes(s.id)
                              ? { ...s, roles: s.roles.filter((r) => r.id !== roleId) }
                              : s,
                          ),
                        )

                        toast({
                          title: "Role Reassigned",
                          description: `${role.title} removed from other stakeholders (Single Person role)`,
                        })
                      }
                    }

                    // Check if stakeholder already has this role
                    const { data: existingRole } = await db
                      .from("stakeholder_roles")
                      .select("id")
                      .eq("stakeholder_id", stakeholderId)
                      .eq("role_id", roleId)
                      .single()

                    if (!existingRole) {
                      // Assign role to stakeholder
                      await db.from("stakeholder_roles").insert({
                        stakeholder_id: stakeholderId,
                        role_id: roleId,
                      })

                      // Update local state
                      setStakeholders(
                        stakeholders.map((s) => (s.id === stakeholderId ? { ...s, roles: [...s.roles, role] } : s)),
                      )

                      toast({
                        title: "Role Assigned",
                        description: `${role.title} assigned to ${stakeholders.find((s) => s.id === stakeholderId)?.name}`,
                      })
                    }

                    await fetchStakeholders()
                  }
                }}
              >
                <SelectTrigger id={field.id} className="text-foreground border-primary/20 bg-secondary">
                  <SelectValue placeholder="Select stakeholder" />
                </SelectTrigger>
                <SelectContent>
                  {stakeholders.map((stakeholder) => (
                    <SelectItem key={stakeholder.id} value={stakeholder.id}>
                      {stakeholder.name}
                      {stakeholder.roles.some((r) => r.id === roleId) && (
                        <span className="ml-2 text-xs text-muted-foreground">(has role)</span>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        )

      default:
        return null
    }
  }

  const renderContainer = (container: DatasetContainer, level = 0) => {
    const containerFields = fields.filter((f) => f.container_id === container.id)
    const childContainers = containers.filter((c) => c.parent_id === container.id)

    const hasVisibleFields = containerFields.length > 0
    const childrenHaveFields = childContainers.some((child) => {
      const childFields = fields.filter((f) => f.container_id === child.id)
      const grandchildren = containers.filter((c) => c.parent_id === child.id)
      return childFields.length > 0 || grandchildren.length > 0
    })

    // If no fields in this container or any children, don't render it
    if (!hasVisibleFields && !childrenHaveFields) {
      return null
    }

    return (
      <div key={container.id} className={level > 0 ? "ml-6 mt-4" : "mt-4"}>
        {level > 0 && <h3 className="text-lg font-semibold text-foreground mb-4">{container.title}</h3>}

        {containerFields.length > 0 && (
          <div className="mb-6 space-y-8">{containerFields.map((field) => renderField(field))}</div>
        )}

        {childContainers.map((child) => renderContainer(child, level + 1))}
      </div>
    )
  }

  const handleCreateStakeholder = async () => {
    if (!item || !stakeholderForm.name.trim()) {
      toast({
        title: "Error",
        description: "Name is required",
        variant: "destructive",
      })
      return
    }

    const db = createClient()
    const {
      data: { user },
    } = await db.auth.getUser()

    if (!user) return

    if (stakeholderForm.roleIds.length > 0) {
      const { data: roleDetails } = await db.from("roles").select("*").in("id", stakeholderForm.roleIds)

      const singlePersonRoles = roleDetails?.filter((r: Role) => r.classification?.toLowerCase() === "singleperson") || []

      if (singlePersonRoles.length > 0) {
        // Get all stakeholders for this portfolio item
        const { data: existingStakeholders } = await db
          .from("stakeholders")
          .select("id")
          .eq("portfolio_item_id", item.id)

        if (existingStakeholders && existingStakeholders.length > 0) {
          const stakeholderIds = existingStakeholders.map((s: { id: string }) => s.id)

          // Remove single person roles from all existing stakeholders
          for (const role of singlePersonRoles) {
            await db
              .from("stakeholder_roles")
              .delete()
              .eq("role_id", role.id)
              .in("stakeholder_id", stakeholderIds)
          }

          // Update local state to reflect role removals
          setStakeholders(
            stakeholders.map((s) => ({
              ...s,
              roles: s.roles.filter((r) => !singlePersonRoles.some((spr: Role) => spr.id === r.id)),
            })),
          )

          toast({
            title: "Roles Reassigned",
            description: `${singlePersonRoles.map((r: Role) => r.title).join(", ")} removed from other stakeholders (Single Person roles)`,
          })
        }
      }
    }

    // Create stakeholder
    const { data: newStakeholder, error: stakeholderError } = await db
      .from("stakeholders")
      .insert({
        portfolio_item_id: item.id,
        name: stakeholderForm.name.trim(),
        email: stakeholderForm.email.trim(),
        type: stakeholderForm.type,
        fte_cost_per_year: parseFteCost(stakeholderForm.fteCostPerYear),
        created_by: user.id,
      })
      .select()
      .single()

    if (stakeholderError) {
      toast({
        title: "Error",
        description: "Failed to create stakeholder",
        variant: "destructive",
      })
      return
    }

    // Add roles
    if (stakeholderForm.roleIds.length > 0) {
      const roleInserts = stakeholderForm.roleIds.map((roleId) => ({
        stakeholder_id: newStakeholder.id,
        role_id: roleId,
      }))

      await db.from("stakeholder_roles").insert(roleInserts)
    }

    // Add new stakeholder to local state
    const selectedRoles = roles.filter((r) => stakeholderForm.roleIds.includes(r.id))
    setStakeholders((prev) => [...prev, { ...newStakeholder, roles: selectedRoles }])

    setIsCreatingStakeholder(false)
    setStakeholderForm(EMPTY_STAKEHOLDER_FORM)

    toast({
      title: "Success",
      description: "Stakeholder created successfully",
    })
  }

  const handleUpdateStakeholder = async (stakeholderId: string) => {
    if (!stakeholderForm.name.trim()) {
      toast({
        title: "Error",
        description: "Name is required",
        variant: "destructive",
      })
      return
    }

    const db = createClient()

    if (stakeholderForm.roleIds.length > 0) {
      const { data: roleDetails } = await db.from("roles").select("*").in("id", stakeholderForm.roleIds)

      const singlePersonRoles = roleDetails?.filter((r: Role) => r.classification?.toLowerCase() === "singleperson") || []

      if (singlePersonRoles.length > 0) {
        // Get all OTHER stakeholders for this portfolio item
        const { data: otherStakeholders } = await db
          .from("stakeholders")
          .select("id")
          .eq("portfolio_item_id", item!.id)
          .neq("id", stakeholderId)

        if (otherStakeholders && otherStakeholders.length > 0) {
          const otherStakeholderIds = otherStakeholders.map((s: { id: string }) => s.id)

          // Remove single person roles from OTHER stakeholders
          for (const role of singlePersonRoles) {
            await db
              .from("stakeholder_roles")
              .delete()
              .eq("role_id", role.id)
              .in("stakeholder_id", otherStakeholderIds)
          }

          toast({
            title: "Roles Reassigned",
            description: `${singlePersonRoles.map((r: Role) => r.title).join(", ")} removed from other stakeholders (Single Person roles)`,
          })
        }
      }
    }

    // Update stakeholder basic info
    const fteCostPerYear = parseFteCost(stakeholderForm.fteCostPerYear)
    const previousFteCost = stakeholders.find((s) => s.id === stakeholderId)?.fte_cost_per_year ?? null
    const { error: updateError } = await db
      .from("stakeholders")
      .update({
        name: stakeholderForm.name.trim(),
        email: stakeholderForm.email.trim(),
        type: stakeholderForm.type,
        fte_cost_per_year: fteCostPerYear,
      })
      .eq("id", stakeholderId)

    if (updateError) {
      toast({
        title: "Error",
        description: "Failed to update stakeholder",
        variant: "destructive",
      })
      return
    }

    // The FTE cost lives on the stakeholder; mirror changes onto the resources they staff
    if (fteCostPerYear !== previousFteCost) {
      await saveStakeholderFteCost(stakeholderId, fteCostPerYear)
    }

    // Get current roles
    const { data: currentRoleMappings } = await db
      .from("stakeholder_roles")
      .select("role_id")
      .eq("stakeholder_id", stakeholderId)

    const currentRoleIds: string[] = currentRoleMappings?.map((rm: { role_id: string }) => rm.role_id) || []

    // Determine which roles to add and which to remove
    const rolesToAdd = stakeholderForm.roleIds.filter((roleId) => !currentRoleIds.includes(roleId))
    const rolesToRemove = currentRoleIds.filter((roleId) => !stakeholderForm.roleIds.includes(roleId))

    // Remove unselected roles
    if (rolesToRemove.length > 0) {
      await db.from("stakeholder_roles").delete().eq("stakeholder_id", stakeholderId).in("role_id", rolesToRemove)
    }

    // Add new roles
    if (rolesToAdd.length > 0) {
      const roleInserts = rolesToAdd.map((roleId) => ({
        stakeholder_id: stakeholderId,
        role_id: roleId,
      }))
      await db.from("stakeholder_roles").insert(roleInserts)
    }

    await fetchStakeholders()

    // Fetch updated stakeholders with roles to update field values
    const { data: updatedStakeholdersData } = await db
      .from("stakeholders")
      .select("*")
      .eq("portfolio_item_id", item!.id)

    if (updatedStakeholdersData) {
      const stakeholdersWithUpdatedRoles = await Promise.all(
        updatedStakeholdersData.map(async (stakeholder: Stakeholder) => {
          const { data: stakeholderRoles } = await db
            .from("stakeholder_roles")
            .select("role_id")
            .eq("stakeholder_id", stakeholder.id)

          const roleIds = stakeholderRoles?.map((sr: { role_id: string }) => sr.role_id) || []
          return { stakeholder, roleIds }
        }),
      )

      // Update role field values based on current role assignments
      const updatedValues = { ...values }
      fields
        .filter((f) => f.field_type === "role")
        .forEach((field) => {
          const roleConfig = field.options_config as any
          const roleId = roleConfig?.role_id
          if (roleId) {
            // Find which stakeholder now has this role
            const stakeholderWithRole = stakeholdersWithUpdatedRoles.find((s) => s.roleIds.includes(roleId))
            if (stakeholderWithRole) {
              updatedValues[field.id] = stakeholderWithRole.stakeholder.id
            } else {
              // No stakeholder has this role, clear the field
              updatedValues[field.id] = ""
            }
          }
        })
      setValues(updatedValues)
    }

    setEditingStakeholder(null)
    setStakeholderForm(EMPTY_STAKEHOLDER_FORM)

    toast({
      title: "Success",
      description: "Stakeholder updated successfully",
    })
  }

  const handleDeleteStakeholder = async (stakeholderId: string) => {
    const db = createClient()

    const { error } = await db.from("stakeholders").delete().eq("id", stakeholderId)

    if (error) {
      toast({
        title: "Error",
        description: "Failed to delete stakeholder",
        variant: "destructive",
      })
      return
    }

    setStakeholders(stakeholders.filter((s) => s.id !== stakeholderId))

    toast({
      title: "Success",
      description: "Stakeholder deleted successfully",
    })
  }

  const startEditStakeholder = (stakeholder: StakeholderWithRoles) => {
    setEditingStakeholder(stakeholder.id)
    setStakeholderForm({
      name: stakeholder.name,
      email: stakeholder.email ?? "",
      type: stakeholder.type ?? "internal",
      fteCostPerYear: stakeholder.fte_cost_per_year?.toString() ?? "",
      roleIds: stakeholder.roles.map((r) => r.id),
    })
  }

  const cancelEdit = () => {
    setEditingStakeholder(null)
    setIsCreatingStakeholder(false)
    setStakeholderForm(EMPTY_STAKEHOLDER_FORM)
  }

  // FTE cost edits in Roadmap & Financials or Controlling (already saved by those tabs)
  // update the stakeholder list shared by the Stakeholders and Roadmap tabs
  const handleStakeholderFteCostChange = (stakeholderId: string, fteCostPerYear: number | null) => {
    setStakeholders((prev) =>
      prev.map((s) => (s.id === stakeholderId ? { ...s, fte_cost_per_year: fteCostPerYear } : s)),
    )
  }

  const toggleRole = (roleId: string) => {
    setStakeholderForm((prev) => ({
      ...prev,
      roleIds: prev.roleIds.includes(roleId) ? prev.roleIds.filter((id) => id !== roleId) : [...prev.roleIds, roleId],
    }))
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background to-secondary/20">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    )
  }

  if (error || !item) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background to-secondary/20">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Error</CardTitle>
            <CardDescription>{error || "Item not found"}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => router.push("/dashboard")}>Back to Dashboard</Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const rootContainers = containers.filter((c) => c.parent_id === null)

  const visibleRootContainers = rootContainers.filter((container) => {
    const containerFields = fields.filter((f) => f.container_id === container.id)
    const childContainers = containers.filter((c) => c.parent_id === container.id)

    const hasVisibleFields = containerFields.length > 0
    const childrenHaveFields = childContainers.some((child) => {
      const childFields = fields.filter((f) => f.container_id === child.id)
      return childFields.length > 0
    })

    return hasVisibleFields || childrenHaveFields
  })

  return (
    <div className="min-h-screen bg-gradient-to-br from-background to-secondary/20">
      <header className="border-b border-border backdrop-blur-sm sticky top-0 z-50 bg-background">
        <div className="container mx-auto flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4 flex-1">
            <Button variant="ghost" size="icon" onClick={() => router.push(`/portfolio/${item.portfolio_id}`)}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="flex-1">
              {isEditingTitle ? (
                <div className="flex items-center gap-2">
                  <Input
                    value={editedTitle}
                    onChange={(e) => setEditedTitle(e.target.value)}
                    className="text-xl font-bold text-foreground h-10"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleTitleSave()
                      if (e.key === "Escape") handleTitleCancel()
                    }}
                  />
                  <Button size="icon" variant="ghost" onClick={handleTitleSave} className="h-8 w-8">
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={handleTitleCancel} className="h-8 w-8">
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold text-foreground">{item.title}</h1>
                  <Button size="icon" variant="ghost" onClick={handleTitleEdit} className="h-8 w-8">
                    <Pencil className="h-4 w-4" />
                  </Button>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                {portfolio?.title} • {phase?.title}
              </p>
            </div>
          </div>
          <Button onClick={handleSave} disabled={isSaving}>
            <Save className="mr-2 h-4 w-4" />
            {isSaving ? "Saving..." : "Save"}
          </Button>
        </div>
      </header>

      <main className="container mx-auto p-6">
        {visibleRootContainers.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>No Dataset Configured</CardTitle>
              <CardDescription>
                Please configure a dataset structure in the portfolio admin to add fields to this item.
              </CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <Tabs defaultValue={visibleRootContainers[0]?.id} className="w-full">
            <TabsList className="mb-6 bg-muted">
              {visibleRootContainers.map((container) => (
                <TabsTrigger key={container.id} value={container.id}>
                  {container.title}
                </TabsTrigger>
              ))}
              <TabsTrigger value="stakeholders">Stakeholders</TabsTrigger>
              <TabsTrigger value="roadmap">Roadmap & Financials</TabsTrigger>
              <TabsTrigger value="controlling">Controlling</TabsTrigger>
            </TabsList>

            {visibleRootContainers.map((container) => (
              <TabsContent key={container.id} value={container.id}>
                <div className="rounded-lg border border-border bg-secondary overflow-hidden">
                  <div className="border-b border-border px-6 py-4 bg-muted">
                    <h2 className="text-xl font-semibold text-foreground">{container.title}</h2>
                  </div>
                  <div className="p-6 bg-muted">{renderContainer(container)}</div>
                </div>
              </TabsContent>
            ))}

            <TabsContent value="stakeholders">
              <div className="rounded-lg border border-border bg-secondary overflow-hidden">
                <div className="border-b border-border px-6 py-4 bg-muted">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-xl font-semibold text-foreground">Stakeholders</h2>
                      <p className="text-sm text-muted-foreground">Manage stakeholders for this portfolio item</p>
                    </div>
                    {!isCreatingStakeholder && (
                      <Button onClick={() => setIsCreatingStakeholder(true)}>Add Stakeholder</Button>
                    )}
                  </div>
                </div>
                <div className="p-6 bg-muted">
                  {isCreatingStakeholder && (
                    <Card className="mb-6 bg-primary/90 border-primary">
                      <CardHeader>
                        <CardTitle className="text-lg text-primary-foreground">New Stakeholder</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="space-y-2">
                          <Label htmlFor="new-name" className="text-primary-foreground">
                            Name
                          </Label>
                          <Input
                            id="new-name"
                            value={stakeholderForm.name}
                            onChange={(e) => setStakeholderForm({ ...stakeholderForm, name: e.target.value })}
                            placeholder="Enter name"
                            className="text-foreground border-primary"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="new-email" className="text-primary-foreground">
                            Email (Optional)
                          </Label>
                          <Input
                            id="new-email"
                            type="email"
                            value={stakeholderForm.email}
                            onChange={(e) => setStakeholderForm({ ...stakeholderForm, email: e.target.value })}
                            placeholder="Enter email (optional)"
                            className="text-foreground border-primary"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label htmlFor="new-type" className="text-primary-foreground">
                              Type
                            </Label>
                            <Select
                              value={stakeholderForm.type}
                              onValueChange={(value: "internal" | "external") =>
                                setStakeholderForm({ ...stakeholderForm, type: value })
                              }
                            >
                              <SelectTrigger id="new-type" className="text-foreground border-primary bg-background">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="internal">Internal</SelectItem>
                                <SelectItem value="external">External</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="new-fte-cost" className="text-primary-foreground">
                              FTE Cost per Year (€)
                            </Label>
                            <Input
                              id="new-fte-cost"
                              type="number"
                              min="0"
                              value={stakeholderForm.fteCostPerYear}
                              onChange={(e) => setStakeholderForm({ ...stakeholderForm, fteCostPerYear: e.target.value })}
                              placeholder="e.g., 120000"
                              className="text-foreground border-primary"
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label className="text-primary-foreground">Roles</Label>
                          {roles.length === 0 ? (
                            <p className="text-sm text-primary-foreground/70">
                              No roles defined. Add roles in portfolio admin.
                            </p>
                          ) : (
                            <div className="space-y-2 border-primary-foreground/20 border rounded-lg px-3 py-3">
                              {roles.map((role) => (
                                <div key={role.id} className="flex items-center space-x-2">
                                  <Checkbox
                                    id={`new-role-${role.id}`}
                                    checked={stakeholderForm.roleIds.includes(role.id)}
                                    onCheckedChange={() => toggleRole(role.id)}
                                  />
                                  <Label
                                    htmlFor={`new-role-${role.id}`}
                                    className="text-primary-foreground font-normal cursor-pointer flex items-center gap-2"
                                  >
                                    {role.title}
                                    <span className="text-xs px-2 py-0.5 rounded bg-background text-foreground">
                                      {role.category}
                                    </span>
                                  </Label>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <Button onClick={handleCreateStakeholder}>Create</Button>
                          <Button variant="outline" onClick={cancelEdit}>
                            Cancel
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  <div className="space-y-4">
                    {stakeholders.length === 0 ? (
                      <p className="text-muted-foreground text-center py-8">
                        No stakeholders yet. Click &quot;Add Stakeholder&quot; to get started.
                      </p>
                    ) : (
                      stakeholders.map((stakeholder) => (
                        <Card
                          className="border-primary/20 hover:border-primary/50 hover:shadow-lg transition-all bg-card"
                          key={stakeholder.id}
                        >
                          <CardContent className="pt-6">
                            {editingStakeholder === stakeholder.id ? (
                              <div className="space-y-4">
                                <div className="space-y-2">
                                  <Label htmlFor={`edit-name-${stakeholder.id}`} className="text-primary-foreground">
                                    Name
                                  </Label>
                                  <Input
                                    id={`edit-name-${stakeholder.id}`}
                                    value={stakeholderForm.name}
                                    onChange={(e) => setStakeholderForm({ ...stakeholderForm, name: e.target.value })}
                                    className="text-foreground border-primary"
                                  />
                                </div>
                                <div className="space-y-2">
                                  <Label htmlFor={`edit-email-${stakeholder.id}`} className="text-primary-foreground">
                                    Email (Optional)
                                  </Label>
                                  <Input
                                    id={`edit-email-${stakeholder.id}`}
                                    type="email"
                                    value={stakeholderForm.email}
                                    onChange={(e) => setStakeholderForm({ ...stakeholderForm, email: e.target.value })}
                                    placeholder="Optional"
                                    className="text-foreground border-primary"
                                  />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                  <div className="space-y-2">
                                    <Label htmlFor={`edit-type-${stakeholder.id}`} className="text-primary-foreground">
                                      Type
                                    </Label>
                                    <Select
                                      value={stakeholderForm.type}
                                      onValueChange={(value: "internal" | "external") =>
                                        setStakeholderForm({ ...stakeholderForm, type: value })
                                      }
                                    >
                                      <SelectTrigger
                                        id={`edit-type-${stakeholder.id}`}
                                        className="text-foreground border-primary"
                                      >
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="internal">Internal</SelectItem>
                                        <SelectItem value="external">External</SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </div>
                                  <div className="space-y-2">
                                    <Label
                                      htmlFor={`edit-fte-cost-${stakeholder.id}`}
                                      className="text-primary-foreground"
                                    >
                                      FTE Cost per Year (€)
                                    </Label>
                                    <Input
                                      id={`edit-fte-cost-${stakeholder.id}`}
                                      type="number"
                                      min="0"
                                      value={stakeholderForm.fteCostPerYear}
                                      onChange={(e) =>
                                        setStakeholderForm({ ...stakeholderForm, fteCostPerYear: e.target.value })
                                      }
                                      placeholder="e.g., 120000"
                                      className="text-foreground border-primary"
                                    />
                                  </div>
                                </div>
                                <div className="space-y-2">
                                  <Label className="text-primary-foreground">Roles</Label>
                                  <div className="space-y-2 border-primary-foreground/20 border rounded-lg px-3 py-3">
                                    {roles.map((role) => (
                                      <div key={role.id} className="flex items-center space-x-2">
                                        <Checkbox
                                          id={`edit-role-${stakeholder.id}-${role.id}`}
                                          checked={stakeholderForm.roleIds.includes(role.id)}
                                          onCheckedChange={() => toggleRole(role.id)}
                                        />
                                        <Label
                                          htmlFor={`edit-role-${stakeholder.id}-${role.id}`}
                                          className="font-normal cursor-pointer flex items-center gap-2 text-black text-black"
                                        >
                                          {role.title}
                                          <span className="text-xs px-2 py-1 rounded bg-background text-foreground">
                                            {role.category}
                                          </span>
                                        </Label>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                                <div className="flex gap-2">
                                  <Button onClick={() => handleUpdateStakeholder(stakeholder.id)}>Save</Button>
                                  <Button variant="outline" onClick={cancelEdit}>
                                    Cancel
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div className="flex items-start justify-between">
                                  <div className="flex-1">
                                    <h3 className="text-lg font-semibold text-card-foreground">{stakeholder.name}</h3>
                                    <p className="text-sm text-card-foreground">
                                      {stakeholder.email || "No email provided"}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
                                      <span className="px-2 py-1 rounded bg-secondary text-foreground capitalize">
                                        {stakeholder.type ?? "internal"}
                                      </span>
                                      <span className="text-muted-foreground">
                                        {formatFteCost(stakeholder.fte_cost_per_year)}
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap gap-2 mt-2">
                                      {stakeholder.roles.map((role) => (
                                        <span
                                          key={role.id}
                                          className="text-xs px-2 py-1 rounded text-foreground border border-primary"
                                        >
                                          {role.title} ({role.category})
                                        </span>
                                      ))}
                                      {stakeholder.roles.length === 0 && (
                                        <span className="text-xs text-primary-foreground/70 italic">
                                          No roles assigned
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex gap-2">
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => startEditStakeholder(stakeholder)}
                                    >
                                      Edit
                                    </Button>
                                    <Button
                                      variant="destructive"
                                      size="sm"
                                      onClick={() => handleDeleteStakeholder(stakeholder.id)}
                                    >
                                      Delete
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="roadmap">
              <div className="rounded-lg border border-border bg-secondary overflow-hidden">
                <div className="border-b border-border px-6 py-4 bg-muted">
                  <div>
                    <h2 className="text-xl font-semibold text-foreground">Roadmap & Financials</h2>
                    <p className="text-sm text-muted-foreground">
                      Plan work packages, resources, and costs with timeline visualization
                    </p>
                  </div>
                </div>
                <div className="p-6 bg-muted">
                  <RoadmapPlanner
                    portfolioItemId={id}
                    roles={roles.map((role) => ({
                      id: role.id,
                      title: role.title,
                      category: role.category as "Business" | "IT",
                    }))}
                    stakeholders={stakeholders}
                    onStakeholderUpdate={fetchStakeholders}
                    onStakeholderFteCostChange={handleStakeholderFteCostChange}
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="controlling">
              <div className="rounded-lg border border-border bg-secondary overflow-hidden">
                <div className="border-b border-border px-6 py-4 bg-muted">
                  <div>
                    <h2 className="text-xl font-semibold text-foreground">Controlling</h2>
                    <p className="text-sm text-muted-foreground">
                      Overview of resource costs and budget items with yearly totals
                    </p>
                  </div>
                </div>
                <div className="p-6 bg-muted">
                  <ControllingView
                    portfolioItemId={id}
                    roles={roles.map((role) => ({
                      id: role.id,
                      title: role.title,
                      category: role.category as "Business" | "IT",
                    }))}
                    onStakeholderFteCostChange={handleStakeholderFteCostChange}
                  />
                </div>
              </div>
            </TabsContent>
          </Tabs>
        )}
      </main>
    </div>
  )
}
