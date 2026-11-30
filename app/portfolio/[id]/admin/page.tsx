"use client"

import React from "react"

import { createClient } from "@/lib/db/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useRouter } from 'next/navigation'
import { useEffect, useState, use } from "react"
import { ArrowLeft, GripVertical, Plus, Trash2, Pencil, Check, X, ChevronRight, ChevronDown, List } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/hooks/use-toast"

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
  portfolio_id: string
  title: string
  position: number
  created_at: string
  created_by: string
}

type DatasetContainer = {
  id: string
  portfolio_id: string
  parent_id: string | null
  title: string
  position: number
  created_by: string
  created_at: string
  updated_at: string
}

// Added number to field type definition
type DatasetField = {
  id: string
  container_id: string
  title: string
  field_type: "single_line_text" | "multi_line_text" | "options" | "role" | "date" | "number"
  options_config:
    | {
        values: string[]
        selection_type: "single" | "multiple"
      }
    | {
        role_id: string
      }
    | null
  position: number
  created_by: string
  created_at: string
  updated_at: string
}

type FieldPhaseMapping = {
  field_id: string
  phase_id: string
}

// Added type for roles management
type Role = {
  id: string
  portfolio_id: string
  title: string
  category: "Business" | "IT"
  classification: "SinglePerson" | "MultiPerson" // Added classification field
  created_by: string
  created_at: string
  updated_at: string
}

export default function PortfolioAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null)
  const [organization, setOrganization] = useState<Organization | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [portfolioTitle, setPortfolioTitle] = useState("") // Changed from newTitle to portfolioTitle for clarity
  const [isSaving, setIsSaving] = useState(false)

  const [phases, setPhases] = useState<Phase[]>([])
  const [isLoadingPhases, setIsLoadingPhases] = useState(false)
  const [newPhaseTitle, setNewPhaseTitle] = useState("")
  const [isCreatingPhase, setIsCreatingPhase] = useState(false)
  const [draggedPhaseId, setDraggedPhaseId] = useState<string | null>(null)
  const [editingPhaseId, setEditingPhaseId] = useState<string | null>(null)
  const [editingPhaseTitle, setEditingPhaseTitle] = useState("")

  const [datasetContainers, setDatasetContainers] = useState<DatasetContainer[]>([])
  const [isLoadingDataset, setIsLoadingDataset] = useState(false)
  const [newContainerTitle, setNewContainerTitle] = useState("")
  const [isCreatingContainer, setIsCreatingContainer] = useState(false)
  const [selectedParentId, setSelectedParentId] = useState<string | null>(null)
  const [expandedContainers, setExpandedContainers] = useState<Set<string>>(new Set())
  const [editingContainerId, setEditingContainerId] = useState<string | null>(null)
  const [editingContainerTitle, setEditingContainerTitle] = useState("")
  const [draggedContainerId, setDraggedContainerId] = useState<string | null>(null)
  const [selectedContainerForFields, setSelectedContainerForFields] = useState<string | null>(null)
  const [containerFields, setContainerFields] = useState<Record<string, DatasetField[]>>({})
  const [newFieldTitle, setNewFieldTitle] = useState("")
  const [newFieldType, setNewFieldType] = useState<
    "single_line_text" | "multi_line_text" | "options" | "role" | "date" | "number"
  >("single_line_text")
  const [newFieldOptions, setNewFieldOptions] = useState("")
  const [newFieldSelectionType, setNewFieldSelectionType] = useState<"single" | "multiple">("single")
  const [newFieldRoleId, setNewFieldRoleId] = useState<string>("")
  const [isCreatingField, setIsCreatingField] = useState(false)
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null)
  const [editingFieldData, setEditingFieldData] = useState<Partial<DatasetField>>({})

  const [draggedFieldId, setDraggedFieldId] = useState<string | null>(null)

  const [fieldPhaseMappings, setFieldPhaseMappings] = useState<Record<string, string[]>>({}) // field_id -> phase_ids[]
  const [selectedPhases, setSelectedPhases] = useState<string[]>([])

  const [roles, setRoles] = useState<Role[]>([])
  const [isLoadingRoles, setIsLoadingRoles] = useState(false)
  const [newRoleTitle, setNewRoleTitle] = useState("")
  const [newRoleCategory, setNewRoleCategory] = useState<"Business" | "IT">("Business")
  const [newRoleClassification, setNewRoleClassification] = useState<"SinglePerson" | "MultiPerson">("SinglePerson")
  const [isCreatingRole, setIsCreatingRole] = useState(false)
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null)
  const [editingRoleData, setEditingRoleData] = useState<Partial<Role>>({})

  // State to keep track of the active tab for fetching data only when needed
  const [activeTab, setActiveTab] = useState("general")

  useEffect(() => {
    const fetchPortfolioData = async () => {
      setIsLoading(true)
      const db = createClient()

      // Check auth - removed as it's not directly related to data fetching for this effect
      // const {
      //   data: { user },
      // } = await db.auth.getUser()

      // if (!user) {
      //   router.push("/")
      //   return
      // }

      const { data: portfolioData, error: portfolioError } = await db
        .from("portfolios")
        .select("*")
        .eq("id", id)
        .single()

      if (portfolioError) {
        console.error("Error fetching portfolio:", portfolioError)
        toast({ title: "Error", description: "Failed to load portfolio" })
        setError("Portfolio not found") // Keep error state for UI display
        setIsLoading(false)
        return
      }

      setPortfolio(portfolioData)
      setPortfolioTitle(portfolioData.title) // Changed from newTitle to portfolioTitle to match state
      setIsLoading(false)

      // Fetch organization
      const { data: orgData, error: orgError } = await db
        .from("organizations")
        .select("id, title")
        .eq("id", portfolioData.organization_id)
        .single()

      if (!orgError && orgData) {
        setOrganization(orgData)
      }
    }

    fetchPortfolioData()
    fetchRoles() // Initial fetch for roles tab
  }, [id, router]) // Removed activeTab from dependency array

  // Renamed fetchPortfolio to fetchPortfolioData for clarity - no longer needed as a separate function
  // const fetchPortfolio = async () => { ... }

  const handleUpdatePortfolio = async () => {
    if (!portfolioTitle.trim() || !portfolio) return

    setIsSaving(true)
    const db = createClient()

    const { error } = await db.from("portfolios").update({ title: portfolioTitle.trim() }).eq("id", portfolio.id)

    if (error) {
      toast({ title: "Error", description: `Error updating portfolio: ${error.message}`, variant: "destructive" })
    } else {
      setPortfolio({ ...portfolio, title: portfolioTitle.trim() })
      toast({ title: "Success", description: "Portfolio updated successfully!" })
    }

    setIsSaving(false)
  }

  const fetchPhases = async () => {
    setIsLoadingPhases(true)
    const db = createClient()

    const { data, error } = await db
      .from("phases")
      .select("*")
      .eq("portfolio_id", id)
      .order("position", { ascending: true })

    if (error) {
      console.error("Error fetching phases:", error)
      toast({ title: "Error", description: "Failed to load phases", variant: "destructive" })
    } else {
      setPhases(data || [])
    }

    setIsLoadingPhases(false)
  }

  const handleCreatePhase = async () => {
    if (!newPhaseTitle.trim()) return

    setIsCreatingPhase(true)
    const db = createClient()

    const {
      data: { user },
    } = await db.auth.getUser()

    if (!user) {
      toast({ title: "Error", description: "You must be logged in to create a phase", variant: "destructive" })
      setIsCreatingPhase(false)
      return
    }

    // Calculate next position
    const nextPosition = phases.length > 0 ? Math.max(...phases.map((p) => p.position)) + 1 : 1

    const { error } = await db.from("phases").insert({
      portfolio_id: id,
      title: newPhaseTitle.trim(),
      position: nextPosition,
      created_by: user.id,
    })

    if (error) {
      toast({ title: "Error", description: `Error creating phase: ${error.message}`, variant: "destructive" })
    } else {
      setNewPhaseTitle("")
      fetchPhases()
      toast({ title: "Success", description: "Phase created successfully!" })
    }

    setIsCreatingPhase(false)
  }

  const handleDeletePhase = async (phaseId: string) => {
    if (!confirm("Are you sure you want to delete this phase?")) return

    const db = createClient()

    const { error } = await db.from("phases").delete().eq("id", phaseId)

    if (error) {
      toast({ title: "Error", description: `Error deleting phase: ${error.message}`, variant: "destructive" })
    } else {
      setFieldPhaseMappings((prev) => {
        const updated = { ...prev }
        Object.keys(updated).forEach((fieldId) => {
          updated[fieldId] = updated[fieldId].filter((pid) => pid !== phaseId)
        })
        return updated
      })
      fetchPhases()
      toast({ title: "Success", description: "Phase deleted successfully!" })
    }
  }

  const handleDragStartPhase = (phaseId: string) => {
    setDraggedPhaseId(phaseId)
  }

  const handleDragOverPhase = (e: React.DragEvent) => {
    e.preventDefault()
  }

  const handleDropPhase = async (targetPhaseId: string) => {
    if (!draggedPhaseId || draggedPhaseId === targetPhaseId) {
      setDraggedPhaseId(null)
      return
    }

    const draggedIndex = phases.findIndex((p) => p.id === draggedPhaseId)
    const targetIndex = phases.findIndex((p) => p.id === targetPhaseId)

    // Reorder phases
    const newPhases = [...phases]
    const [dragged] = newPhases.splice(draggedIndex, 1)
    newPhases.splice(targetIndex, 0, dragged)

    // Update positions
    const updatedPhases = newPhases.map((phase, index) => ({
      ...phase,
      position: index + 1,
    }))

    setPhases(updatedPhases)
    setDraggedPhaseId(null)

    // Save to database
    const db = createClient()

    try {
      for (const phase of updatedPhases) {
        await db.from("phases").update({ position: phase.position }).eq("id", phase.id)
      }
      toast({ title: "Success", description: "Phases reordered successfully!" })
    } catch (error: any) {
      console.error("Error updating phase positions:", error)
      if (error.message?.includes("position") || error.code === "42703") {
        toast({
          title: "Error",
          description: "Please run the SQL script 008_add_position_to_phases.sql to enable drag and drop reordering.",
          variant: "destructive",
        })
      } else {
        toast({ title: "Error", description: `Error reordering phases: ${error.message}`, variant: "destructive" })
      }
      // Refresh to get original order
      fetchPhases()
    }
  }

  const handleStartEditPhase = (phase: Phase) => {
    setEditingPhaseId(phase.id)
    setEditingPhaseTitle(phase.title)
  }

  const handleCancelEditPhase = () => {
    setEditingPhaseId(null)
    setEditingPhaseTitle("")
  }

  const handleSaveEditPhase = async (phaseId: string) => {
    if (!editingPhaseTitle.trim()) return

    const db = createClient()

    const { error } = await db.from("phases").update({ title: editingPhaseTitle.trim() }).eq("id", phaseId)

    if (error) {
      toast({ title: "Error", description: `Error updating phase: ${error.message}`, variant: "destructive" })
    } else {
      setPhases(phases.map((p) => (p.id === phaseId ? { ...p, title: editingPhaseTitle.trim() } : p)))
      setEditingPhaseId(null)
      setEditingPhaseTitle("")
      toast({ title: "Success", description: "Phase updated successfully!" })
    }
  }

  const fetchDatasetContainers = async () => {
    setIsLoadingDataset(true)
    const db = createClient()

    const { data, error } = await db
      .from("dataset_containers")
      .select("*")
      .eq("portfolio_id", id)
      .order("created_at", { ascending: true })

    if (error) {
      console.error("Error fetching dataset containers:", error)
      toast({ title: "Error", description: "Failed to load dataset containers", variant: "destructive" })
    } else {
      setDatasetContainers(data || [])
    }

    setIsLoadingDataset(false)
  }

  const fetchContainerFields = async (containerId: string) => {
    const db = createClient()

    const { data, error } = await db
      .from("dataset_fields")
      .select("*")
      .eq("container_id", containerId)
      .order("position", { ascending: true })

    if (error) {
      console.error("Error fetching fields:", error)
      toast({ title: "Error", description: "Failed to load fields for container", variant: "destructive" })
    } else {
      setContainerFields((prev) => ({
        ...prev,
        [containerId]: data || [],
      }))

      if (data && data.length > 0) {
        const fieldIds = data.map((f: DatasetField) => f.id)
        const { data: mappings } = await db
          .from("field_phase_mappings")
          .select("field_id, phase_id")
          .in("field_id", fieldIds)

        if (mappings) {
          const mappingsByField: Record<string, string[]> = {}
          mappings.forEach((mapping: any) => {
            if (!mappingsByField[mapping.field_id]) {
              mappingsByField[mapping.field_id] = []
            }
            mappingsByField[mapping.field_id].push(mapping.phase_id)
          })
          setFieldPhaseMappings((prev) => ({ ...prev, ...mappingsByField }))
        }
      }
    }
  }

  const handleCreateContainer = async () => {
    if (!newContainerTitle.trim()) return

    setIsCreatingContainer(true)
    const db = createClient()

    const {
      data: { user },
    } = await db.auth.getUser()

    if (!user) {
      toast({ title: "Error", description: "You must be logged in to create a container", variant: "destructive" })
      setIsCreatingContainer(false)
      return
    }

    const siblingsAtSameLevel = datasetContainers.filter((c) => c.parent_id === selectedParentId)
    const nextPosition =
      siblingsAtSameLevel.length > 0 ? Math.max(...siblingsAtSameLevel.map((c) => c.position)) + 1 : 1

    const { error } = await db.from("dataset_containers").insert({
      portfolio_id: id,
      parent_id: selectedParentId,
      title: newContainerTitle.trim(),
      position: nextPosition,
      created_by: user.id,
    })

    if (error) {
      toast({ title: "Error", description: `Error creating container: ${error.message}`, variant: "destructive" })
    } else {
      setNewContainerTitle("")
      setSelectedParentId(null)
      fetchDatasetContainers()
      toast({ title: "Success", description: "Container created successfully!" })
    }

    setIsCreatingContainer(false)
  }

  const handleCreateField = async () => {
    if (!newFieldTitle.trim() || !selectedContainerForFields) return

    if (newFieldType === "role" && !newFieldRoleId) {
      toast({ title: "Error", description: "Please select a role for this field", variant: "destructive" })
      return
    }

    setIsCreatingField(true)
    const db = createClient()

    const {
      data: { user },
    } = await db.auth.getUser()

    if (!user) {
      toast({ title: "Error", description: "You must be logged in to create a field", variant: "destructive" })
      setIsCreatingField(false)
      return
    }

    const existingFields = containerFields[selectedContainerForFields] || []
    const nextPosition = existingFields.length > 0 ? Math.max(...existingFields.map((f) => f.position)) + 1 : 1

    let optionsConfig = null
    if (newFieldType === "options") {
      const values = newFieldOptions
        .split("\n")
        .map((v) => v.trim())
        .filter((v) => v)
      if (values.length === 0) {
        toast({ title: "Error", description: "Please provide at least one option value", variant: "destructive" })
        setIsCreatingField(false)
        return
      }
      optionsConfig = {
        values,
        selection_type: newFieldSelectionType,
      }
    }

    if (newFieldType === "role") {
      optionsConfig = {
        role_id: newFieldRoleId,
      }
    }

    const { data: newField, error } = await db
      .from("dataset_fields")
      .insert({
        container_id: selectedContainerForFields,
        title: newFieldTitle.trim(),
        field_type: newFieldType,
        options_config: optionsConfig,
        position: nextPosition,
        created_by: user.id,
      })
      .select()
      .single()

    if (error) {
      toast({ title: "Error", description: `Error creating field: ${error.message}`, variant: "destructive" })
    } else {
      if (selectedPhases.length > 0 && newField) {
        const mappings = selectedPhases.map((phaseId) => ({
          field_id: newField.id,
          phase_id: phaseId,
        }))
        await db.from("field_phase_mappings").insert(mappings)
      }

      setNewFieldTitle("")
      setNewFieldType("single_line_text")
      setNewFieldOptions("")
      setNewFieldSelectionType("single")
      setNewFieldRoleId("")
      setSelectedPhases([])
      fetchContainerFields(selectedContainerForFields)
      toast({ title: "Success", description: "Field created successfully!" })
    }

    setIsCreatingField(false)
  }

  const handleDeleteContainer = async (containerId: string) => {
    if (!confirm("Are you sure? This will delete the container and all its children.")) return

    const db = createClient()

    const { error } = await db.from("dataset_containers").delete().eq("id", containerId)

    if (error) {
      toast({ title: "Error", description: `Error deleting container: ${error.message}`, variant: "destructive" })
    } else {
      fetchDatasetContainers()
      toast({ title: "Success", description: "Container deleted successfully!" })
    }
  }

  const handleDeleteField = async (fieldId: string, containerId: string) => {
    if (!confirm("Are you sure you want to delete this field?")) return

    const db = createClient()
    const { error } = await db.from("dataset_fields").delete().eq("id", fieldId)

    if (error) {
      toast({ title: "Error", description: `Error deleting field: ${error.message}`, variant: "destructive" })
    } else {
      fetchContainerFields(containerId)
      toast({ title: "Success", description: "Field deleted successfully!" })
    }
  }

  const toggleExpand = (containerId: string) => {
    const newExpanded = new Set(expandedContainers)
    if (newExpanded.has(containerId)) {
      newExpanded.delete(containerId)
    } else {
      newExpanded.add(containerId)
    }
    setExpandedContainers(newExpanded)
  }

  const handleStartEditContainer = (container: DatasetContainer) => {
    setEditingContainerId(container.id)
    setEditingContainerTitle(container.title)
  }

  const handleCancelEditContainer = () => {
    setEditingContainerId(null)
    setEditingContainerTitle("")
  }

  const handleSaveEditContainer = async (containerId: string) => {
    if (!editingContainerTitle.trim()) return

    const db = createClient()

    const { error } = await db
      .from("dataset_containers")
      .update({ title: editingContainerTitle.trim() })
      .eq("id", containerId)

    if (error) {
      toast({ title: "Error", description: `Error updating container: ${error.message}`, variant: "destructive" })
    } else {
      setDatasetContainers(
        datasetContainers.map((c) => (c.id === containerId ? { ...c, title: editingContainerTitle.trim() } : c)),
      )
      setEditingContainerId(null)
      setEditingContainerTitle("")
      toast({ title: "Success", description: "Container updated successfully!" })
    }
  }

  const handleStartEditField = (field: DatasetField) => {
    setEditingFieldId(field.id)
    setEditingFieldData({
      title: field.title,
      field_type: field.field_type,
      options_config: field.options_config,
    })
    setSelectedPhases(fieldPhaseMappings[field.id] || [])
    if (
      field.field_type === "role" &&
      field.options_config &&
      typeof field.options_config === "object" &&
      "role_id" in field.options_config
    ) {
      setNewFieldRoleId(field.options_config.role_id)
    } else if (
      field.field_type === "options" &&
      field.options_config &&
      typeof field.options_config === "object" &&
      "values" in field.options_config
    ) {
      // Pre-fill options and selection type if editing an options field
      const { values, selection_type } = field.options_config
      setEditingFieldData((prev) => ({
        ...prev,
        options_config: { values, selection_type },
      }))
    }
  }

  const handleSaveEditField = async (fieldId: string, containerId: string) => {
    if (!editingFieldData.title?.trim()) return

    const db = createClient()

    const optionsConfig = editingFieldData.options_config
    if (editingFieldData.field_type === "options" && optionsConfig) {
      if (!("values" in optionsConfig) || !optionsConfig.values || optionsConfig.values.length === 0) {
        toast({ title: "Error", description: "Please provide at least one option value", variant: "destructive" })
        return
      }
    }

    // Handle role field config update
    let finalOptionsConfig = optionsConfig
    if (editingFieldData.field_type === "role") {
      if (!newFieldRoleId) {
        toast({ title: "Error", description: "Please select a role for this field", variant: "destructive" })
        return
      }
      finalOptionsConfig = { role_id: newFieldRoleId }
    } else if (editingFieldData.field_type !== "options" && finalOptionsConfig && "role_id" in finalOptionsConfig) {
      // If switching from role to another type, remove role_id
      finalOptionsConfig = null
    }

    const { error } = await db
      .from("dataset_fields")
      .update({
        title: editingFieldData.title.trim(),
        field_type: editingFieldData.field_type,
        options_config: finalOptionsConfig,
      })
      .eq("id", fieldId)

    if (error) {
      toast({ title: "Error", description: `Error updating field: ${error.message}`, variant: "destructive" })
    } else {
      // Delete existing mappings
      await db.from("field_phase_mappings").delete().eq("field_id", fieldId)

      // Insert new mappings
      if (selectedPhases.length > 0) {
        const mappings = selectedPhases.map((phaseId) => ({
          field_id: fieldId,
          phase_id: phaseId,
        }))
        await db.from("field_phase_mappings").insert(mappings)
      }

      setEditingFieldId(null)
      setEditingFieldData({})
      setSelectedPhases([])
      setNewFieldRoleId("") // Reset role selection
      fetchContainerFields(containerId)
      toast({ title: "Success", description: "Field updated successfully!" })
    }
  }

  const handleCancelEditField = () => {
    setEditingFieldId(null)
    setEditingFieldData({})
    setSelectedPhases([])
    setNewFieldRoleId("") // Reset role selection
  }

  const handleContainerDragStart = (containerId: string) => {
    setDraggedContainerId(containerId)
  }

  const handleContainerDragOver = (e: React.DragEvent) => {
    e.preventDefault()
  }

  const handleContainerDrop = async (targetContainerId: string) => {
    if (!draggedContainerId || draggedContainerId === targetContainerId) {
      setDraggedContainerId(null)
      return
    }

    const draggedContainer = datasetContainers.find((c) => c.id === draggedContainerId)
    const targetContainer = datasetContainers.find((c) => c.id === targetContainerId)

    if (!draggedContainer || !targetContainer || draggedContainer.parent_id !== targetContainer.parent_id) {
      toast({
        title: "Error",
        description: "You can only reorder containers within the same level",
        variant: "destructive",
      })
      setDraggedContainerId(null)
      return
    }

    const sameLevelContainers = datasetContainers.filter((c) => c.parent_id === draggedContainer.parent_id)
    const draggedIndex = sameLevelContainers.findIndex((c) => c.id === draggedContainerId)
    const targetIndex = sameLevelContainers.findIndex((c) => c.id === targetContainerId)

    const newContainers = [...sameLevelContainers]
    const [dragged] = newContainers.splice(draggedIndex, 1)
    newContainers.splice(targetIndex, 0, dragged)

    const updatedContainers = newContainers.map((container, index) => ({
      ...container,
      position: index + 1,
    }))

    const otherContainers = datasetContainers.filter((c) => c.parent_id !== draggedContainer.parent_id)
    setDatasetContainers([...otherContainers, ...updatedContainers].sort((a, b) => a.position - b.position))
    setDraggedContainerId(null)

    const db = createClient()
    try {
      for (const container of updatedContainers) {
        const { error } = await db
          .from("dataset_containers")
          .update({ position: container.position })
          .eq("id", container.id)

        if (error) throw error
      }
      toast({ title: "Success", description: "Containers reordered successfully!" })
    } catch (error: any) {
      console.error("Error updating positions:", error)
      if (error.message?.includes("position") || error.code === "42703") {
        toast({
          title: "Error",
          description:
            "Please run the SQL script 010_add_position_to_containers.sql to enable drag and drop reordering.",
          variant: "destructive",
        })
      } else {
        toast({ title: "Error", description: `Error reordering containers: ${error.message}`, variant: "destructive" })
      }
      // Refresh to get original order
      fetchDatasetContainers()
    }
  }

  const handleFieldDragStart = (fieldId: string) => {
    setDraggedFieldId(fieldId)
  }

  const handleFieldDragOver = (e: React.DragEvent) => {
    e.preventDefault()
  }

  const handleFieldDrop = async (targetFieldId: string, containerId: string) => {
    if (!draggedFieldId || draggedFieldId === targetFieldId) {
      setDraggedFieldId(null)
      return
    }

    const fields = containerFields[containerId] || []
    const draggedIndex = fields.findIndex((f) => f.id === draggedFieldId)
    const targetIndex = fields.findIndex((f) => f.id === targetFieldId)

    // Reorder fields
    const newFields = [...fields]
    const [draggedField] = newFields.splice(draggedIndex, 1)
    newFields.splice(targetIndex, 0, draggedField)

    // Update positions
    const updatedFields = newFields.map((field, index) => ({
      ...field,
      position: index + 1,
    }))

    setContainerFields({
      ...containerFields,
      [containerId]: updatedFields,
    })
    setDraggedFieldId(null)

    // Save to database
    const db = createClient()

    try {
      for (const field of updatedFields) {
        const { error } = await db.from("dataset_fields").update({ position: field.position }).eq("id", field.id)

        if (error) throw error
      }
      toast({ title: "Success", description: "Fields reordered successfully!" })
    } catch (error: any) {
      console.error("Error updating field positions:", error)
      if (error.message?.includes("position") || error.code === "42703") {
        toast({
          title: "Error",
          description: "Please run the SQL script 013_add_position_to_fields.sql to enable field reordering.",
          variant: "destructive",
        })
      } else {
        toast({ title: "Error", description: `Error reordering fields: ${error.message}`, variant: "destructive" })
      }
      // Refresh to get original order
      fetchContainerFields(containerId)
    }
  }

  const togglePhaseSelection = (phaseId: string) => {
    setSelectedPhases((prev) => {
      if (prev.includes(phaseId)) {
        return prev.filter((id) => id !== phaseId)
      } else {
        return [...prev, phaseId]
      }
    })
  }

  async function fetchRoles() {
    setIsLoadingRoles(true)
    const db = createClient()

    const { data, error } = await db
      .from("roles")
      .select("*")
      .eq("portfolio_id", id)
      .order("created_at", { ascending: true })

    if (error) {
      console.error("Error fetching roles:", error)
      toast({ title: "Error", description: "Failed to load roles", variant: "destructive" })
    } else {
      setRoles(data || [])
    }

    setIsLoadingRoles(false)
  }

  const handleCreateRole = async () => {
    if (!newRoleTitle.trim()) return

    setIsCreatingRole(true)
    const db = createClient()

    const {
      data: { user },
    } = await db.auth.getUser()

    if (!user) {
      toast({ title: "Error", description: "You must be logged in to create a role", variant: "destructive" })
      setIsCreatingRole(false)
      return
    }

    const { error } = await db.from("roles").insert({
      portfolio_id: id,
      title: newRoleTitle.trim(),
      category: newRoleCategory,
      classification: newRoleClassification,
      created_by: user.id,
    })

    if (error) {
      toast({ title: "Error", description: `Error creating role: ${error.message}`, variant: "destructive" })
    } else {
      setNewRoleTitle("")
      setNewRoleCategory("Business")
      setNewRoleClassification("SinglePerson")
      fetchRoles()
      toast({ title: "Success", description: "Role created successfully!" })
    }

    setIsCreatingRole(false)
  }

  const handleStartEditRole = (role: Role) => {
    setEditingRoleId(role.id)
    setEditingRoleData({
      title: role.title,
      category: role.category,
      classification: role.classification,
    })
  }

  const handleSaveEditRole = async (roleId: string) => {
    if (!editingRoleData.title?.trim()) return

    const db = createClient()

    const { error } = await db
      .from("roles")
      .update({
        title: editingRoleData.title.trim(),
        category: editingRoleData.category,
        classification: editingRoleData.classification,
      })
      .eq("id", roleId)

    if (error) {
      toast({ title: "Error", description: `Error updating role: ${error.message}`, variant: "destructive" })
    } else {
      setEditingRoleId(null)
      setEditingRoleData({})
      fetchRoles()
      toast({ title: "Success", description: "Role updated successfully!" })
    }
  }

  const handleCancelEditRole = () => {
    setEditingRoleId(null)
    setEditingRoleData({})
  }

  const handleDeleteRole = async (roleId: string) => {
    if (!confirm("Are you sure you want to delete this role?")) return

    const db = createClient()
    const { error } = await db.from("roles").delete().eq("id", roleId)

    if (error) {
      toast({ title: "Error", description: `Error deleting role: ${error.message}`, variant: "destructive" })
    } else {
      fetchRoles()
      toast({ title: "Success", description: "Role deleted successfully!" })
    }
  }

  // Removed the redundant renderContainerTree function definition here as it's defined within the dataset tab

  if (isLoading) {
    return (
      <div className="rounded-lg border-2 border-dashed border-primary/20 p-4">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    )
  }

  if (error || !portfolio) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="rounded-lg bg-card p-6 shadow-lg">
          <h2 className="text-xl font-semibold text-foreground">Error</h2>
          <p className="mt-2 text-sm text-muted-foreground">{error || "Portfolio not found"}</p>
          <Button onClick={() => router.push("/dashboard")} className="mt-4">
            Back to Dashboard
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background px-px">
      <header className="border-b bg-card/80 backdrop-blur-sm">
        <div className="container mx-auto flex items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <Button variant="outline" size="icon" onClick={() => router.push(`/portfolio/${portfolio.id}`)}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground">Portfolio Admin</h1>
              <p className="text-sm text-muted-foreground">{portfolio.title}</p>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto max-w-4xl p-6">
        <Tabs
          value={activeTab} // Use value instead of defaultValue for controlled component
          className="w-full"
          onValueChange={(value) => {
            setActiveTab(value)
            if (value === "phases") {
              fetchPhases()
            } else if (value === "dataset") {
              fetchDatasetContainers()
              fetchRoles()
              fetchPhases() // Also fetch phases for the phase selector
            } else if (value === "roles") {
              fetchRoles()
            }
          }}
        >
          <TabsList className="mb-6">
            <TabsTrigger value="general">General Information</TabsTrigger>
            <TabsTrigger value="phases">Phases</TabsTrigger>
            <TabsTrigger value="dataset">DataSet</TabsTrigger>
            <TabsTrigger value="roles">Roles</TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="space-y-6">
            {/* Use semantic colors for sections */}
            <section className="rounded-lg bg-card p-6 shadow-sm">
              <h2 className="mb-4 text-xl font-semibold text-foreground">General Information</h2>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="title" className="text-foreground">
                    Portfolio Title
                  </Label>
                  <Input
                    id="title"
                    value={portfolioTitle}
                    onChange={(e) => setPortfolioTitle(e.target.value)}
                    placeholder="Enter portfolio title"
                    className="text-foreground"
                  />
                </div>
                <Button onClick={handleUpdatePortfolio}>Update Portfolio</Button>
              </div>
            </section>
          </TabsContent>

          <TabsContent value="phases" className="space-y-6">
            {/* Use semantic colors for sections */}
            <section className="rounded-lg bg-card p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-semibold text-foreground">Phases</h2>
                <Button onClick={() => setIsCreatingPhase(true)} size="sm">
                  <Plus className="mr-2 h-4 w-4" />
                  Add Phase
                </Button>
              </div>

              <div className="mt-6 space-y-4">
                {isCreatingPhase && (
                  <div className="rounded-lg border-2 border-dashed border-primary/20 p-4 bg-accent">
                    <div className="space-y-3">
                      <div className="flex-1 space-y-2">
                        <Label htmlFor="new-phase-title">New Phase Title</Label>
                        <Input
                          id="new-phase-title"
                          value={newPhaseTitle}
                          onChange={(e) => setNewPhaseTitle(e.target.value)}
                          placeholder="Enter phase title (e.g., Ideation, Development)"
                          className="text-foreground"
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              handleCreatePhase()
                            }
                          }}
                        />
                      </div>
                      <Button onClick={handleCreatePhase} disabled={isCreatingPhase || !newPhaseTitle.trim()}>
                        {isCreatingPhase ? "Creating..." : "Create Phase"}
                      </Button>
                      <Button variant="ghost" onClick={() => setIsCreatingPhase(false)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {isLoadingPhases ? (
                  <div className="py-8 text-center text-muted-foreground">Loading phases...</div>
                ) : phases.length === 0 && !isCreatingPhase ? (
                  <div className="rounded-lg border-2 border-dashed border-border py-12 text-center">
                    <p className="text-sm text-muted-foreground">
                      No phases yet. Click &quot;Add Phase&quot; above to create your first one.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Drag to reorder phases
                    </p>
                    {phases.map((phase) => (
                      <div
                        key={phase.id}
                        draggable={editingPhaseId !== phase.id}
                        onDragStart={() => handleDragStartPhase(phase.id)}
                        onDragOver={handleDragOverPhase}
                        onDrop={() => handleDropPhase(phase.id)}
                        className={`flex items-center gap-2 rounded-lg border p-3 ${
                          draggedPhaseId === phase.id
                            ? "border-primary bg-accent opacity-50"
                            : editingPhaseId === phase.id
                              ? "border-primary"
                              : "border-border hover:border-primary hover:shadow-sm cursor-move"
                        }`}
                      >
                        <GripVertical className="h-5 w-5 text-muted-foreground" />
                        <div className="flex-1">
                          {editingPhaseId === phase.id ? (
                            <Input
                              value={editingPhaseTitle}
                              onChange={(e) => setEditingPhaseTitle(e.target.value)}
                              className="text-foreground"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  handleSaveEditPhase(phase.id)
                                } else if (e.key === "Escape") {
                                  handleCancelEditPhase()
                                }
                              }}
                            />
                          ) : (
                            <>
                              <p className="font-medium text-foreground">{phase.title}</p>
                              <p className="text-xs text-muted-foreground">Position: {phase.position}</p>
                            </>
                          )}
                        </div>
                        {editingPhaseId === phase.id ? (
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleSaveEditPhase(phase.id)}
                              className="text-primary hover:bg-accent hover:text-accent-foreground"
                            >
                              <Check className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={handleCancelEditPhase}
                              className="text-muted-foreground hover:bg-secondary"
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleStartEditPhase(phase)}
                              className="hover:bg-secondary"
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeletePhase(phase.id)}
                              className="text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </TabsContent>

          <TabsContent value="dataset" className="space-y-6">
            {/* Use semantic colors for sections */}
            <section className="rounded-lg bg-card p-6 shadow-sm">
              <h2 className="text-xl font-semibold text-foreground">DataSet Structure</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Create and organize nested containers for your portfolio data
              </p>

              <div className="mt-6 space-y-4">
                <div
                  className={`rounded-lg mb-12 border-2 border-dashed p-4 ${
                    selectedParentId ? "border-primary/20 bg-accent" : "border-border"
                  }`}
                >
                  <div className="space-y-3">
                    {selectedParentId && (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <span>Adding child to:</span>
                        <span className="font-medium text-foreground">
                          {datasetContainers.find((c) => c.id === selectedParentId)?.title}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedParentId(null)}
                          className="ml-auto text-xs"
                        >
                          Clear
                        </Button>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <div className="flex-1 space-y-2">
                        <Label htmlFor="container-title">
                          {selectedParentId ? "Child Container Title" : "New Container Title"}
                        </Label>
                        <Input
                          id="container-title"
                          value={newContainerTitle}
                          onChange={(e) => setNewContainerTitle(e.target.value)}
                          placeholder="Enter container title (e.g., Container 1.0, User Data)"
                          className="text-foreground"
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              handleCreateContainer()
                            }
                          }}
                        />
                      </div>
                      <div className="flex items-end">
                        <Button
                          onClick={handleCreateContainer}
                          disabled={isCreatingContainer || !newContainerTitle.trim()}
                        >
                          <Plus className="mr-2 h-4 w-4" />
                          {isCreatingContainer ? "Creating..." : "Add Container"}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>

                {isLoadingDataset ? (
                  <div className="py-8 text-center text-muted-foreground">Loading dataset structure...</div>
                ) : datasetContainers.length === 0 && !isCreatingContainer ? (
                  <div className="rounded-lg border-2 border-dashed border-border py-12 text-center">
                    <p className="text-sm text-muted-foreground">
                      No containers yet. Create your first container above.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Drag to reorder containers within the same level
                    </p>
                    {(() => {
                      const renderContainerTree = (parentId: string | null, depth = 0): React.ReactNode => {
                        const children = datasetContainers
                          .filter((c) => c.parent_id === parentId)
                          .sort((a, b) => a.position - b.position)

                        if (children.length === 0) return null

                        return (
                          <div className={depth > 0 ? "ml-6 border-l-2 border-muted pl-4" : ""}>
                            {children.map((container) => {
                              const hasChildren = datasetContainers.some((c) => c.parent_id === container.id)
                              const isExpanded = expandedContainers.has(container.id)
                              const isEditing = editingContainerId === container.id
                              const isSelectedForFields = selectedContainerForFields === container.id
                              const fields = containerFields[container.id] || []

                              return (
                                <div key={container.id} className="mb-2">
                                  <div
                                    draggable={!isEditing}
                                    onDragStart={() => handleContainerDragStart(container.id)}
                                    onDragOver={handleContainerDragOver}
                                    onDrop={() => handleContainerDrop(container.id)}
                                    className={`flex items-center gap-2 rounded-lg border p-3 transition-all ${
                                      draggedContainerId === container.id
                                        ? "border-primary bg-accent opacity-50"
                                        : isEditing
                                          ? "border-primary"
                                          : isSelectedForFields
                                            ? "border-primary bg-accent/30"
                                            : // : "border-border hover:border-primary hover:shadow-sm cursor-move"
                                              "border-border hover:border-primary hover:shadow-sm cursor-grab"
                                    }`}
                                  >
                                    <GripVertical className="h-5 w-5 text-muted-foreground" />

                                    <button
                                      onClick={() => toggleExpand(container.id)}
                                      className="flex h-6 w-6 items-center justify-center rounded hover:bg-secondary"
                                      disabled={!hasChildren}
                                    >
                                      {hasChildren ? (
                                        isExpanded ? (
                                          <ChevronDown className="h-4 w-4 text-foreground" />
                                        ) : (
                                          <ChevronRight className="h-4 w-4 text-foreground" />
                                        )
                                      ) : (
                                        <div className="h-4 w-4" />
                                      )}
                                    </button>

                                    <div className="flex-1">
                                      {isEditing ? (
                                        <Input
                                          value={editingContainerTitle}
                                          onChange={(e) => setEditingContainerTitle(e.target.value)}
                                          className="text-foreground"
                                          autoFocus
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                              handleSaveEditContainer(container.id)
                                            } else if (e.key === "Escape") {
                                              handleCancelEditContainer()
                                            }
                                          }}
                                        />
                                      ) : (
                                        <>
                                          <p className="font-medium text-foreground">{container.title}</p>
                                          <p className="text-xs text-muted-foreground">
                                            Position: {container.position} • {fields.length} field
                                            {fields.length !== 1 ? "s" : ""}
                                          </p>
                                        </>
                                      )}
                                    </div>

                                    {isEditing ? (
                                      <div className="flex gap-1">
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          onClick={() => handleSaveEditContainer(container.id)}
                                          className="text-primary hover:bg-accent hover:text-accent-foreground"
                                        >
                                          <Check className="h-4 w-4" />
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          onClick={handleCancelEditContainer}
                                          className="text-muted-foreground hover:bg-secondary"
                                        >
                                          <X className="h-4 w-4" />
                                        </Button>
                                      </div>
                                    ) : (
                                      <div className="flex gap-1">
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => {
                                            if (selectedContainerForFields === container.id) {
                                              setSelectedContainerForFields(null)
                                            } else {
                                              setSelectedContainerForFields(container.id)
                                              fetchContainerFields(container.id)
                                            }
                                          }}
                                          className={`text-xs ${
                                            isSelectedForFields
                                              ? "text-primary-foreground bg-primary hover:bg-primary/90"
                                              : "text-primary hover:bg-primary/10"
                                          }`}
                                        >
                                          <List className="mr-1 h-3 w-3" />
                                          Fields
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => {
                                            setSelectedParentId(container.id)
                                            setNewContainerTitle("")
                                          }}
                                          className="text-primary hover:bg-primary/10"
                                        >
                                          <Plus className="mr-1 h-3 w-3" />
                                          Add Child
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          onClick={() => handleStartEditContainer(container)}
                                          className="hover:bg-secondary"
                                        >
                                          <Pencil className="h-4 w-4" />
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          onClick={() => handleDeleteContainer(container.id)}
                                          className="text-destructive hover:bg-destructive/10"
                                        >
                                          <Trash2 className="h-4 w-4" />
                                        </Button>
                                      </div>
                                    )}
                                  </div>

                                  {isSelectedForFields && (
                                    <div className="ml-12 mt-2 rounded-lg border-2 border-primary bg-accent/30 p-4">
                                      <h4 className="font-semibold text-foreground mb-3">
                                        Fields for {container.title}
                                      </h4>

                                      <div className="space-y-3 mb-4 p-8 bg-background rounded-lg">
                                        <Label htmlFor="container-title " className="mb-6">
                                            add your new Fields here:
                                          </Label>
                                        <div className="grid grid-cols-2 gap-3">
                                          <div className="space-y-2">
                                            <Label htmlFor={`field-title-${container.id}`} className="text-xs">
                                              Field Title
                                            </Label>
                                            <Input
                                              id={`field-title-${container.id}`}
                                              value={newFieldTitle}
                                              onChange={(e) => setNewFieldTitle(e.target.value)}
                                              placeholder="e.g., Project Name, Description"
                                              className="text-foreground"
                                            />
                                          </div>
                                          <div className="space-y-2">
                                            <Label htmlFor={`field-type-${container.id}`} className="text-xs">
                                              Field Type
                                            </Label>
                                            <Select
                                              value={newFieldType}
                                              onValueChange={(value: any) => setNewFieldType(value)}
                                            >
                                              <SelectTrigger
                                                id={`field-type-${container.id}`}
                                                className="text-foreground"
                                              >
                                                <SelectValue />
                                              </SelectTrigger>
                                              <SelectContent>
                                                <SelectItem value="single_line_text">Single Line Text</SelectItem>
                                                <SelectItem value="multi_line_text">Multi Line Text</SelectItem>
                                                <SelectItem value="options">Options</SelectItem>
                                                <SelectItem value="role">Role</SelectItem>
                                                <SelectItem value="date">Date</SelectItem>
                                                <SelectItem value="number">Number</SelectItem>
                                              </SelectContent>
                                            </Select>
                                          </div>
                                        </div>

                                        {newFieldType === "options" && (
                                          <div className="space-y-3">
                                            <div className="space-y-2">
                                              <Label htmlFor={`field-options-${container.id}`} className="text-xs">
                                                Options (one per line)
                                              </Label>
                                              <Textarea
                                                id={`field-options-${container.id}`}
                                                value={newFieldOptions}
                                                onChange={(e) => setNewFieldOptions(e.target.value)}
                                                placeholder="Option 1&#10;Option 2&#10;Option 3"
                                                className="text-foreground min-h-[80px]"
                                              />
                                            </div>
                                            <div className="space-y-2">
                                              <Label htmlFor={`field-selection-${container.id}`} className="text-xs">
                                                Selection Type
                                              </Label>
                                              <Select
                                                value={newFieldSelectionType}
                                                onValueChange={(value: any) => setNewFieldSelectionType(value)}
                                              >
                                                <SelectTrigger
                                                  id={`field-selection-${container.id}`}
                                                  className="text-foreground"
                                                >
                                                  <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                  <SelectItem value="single">Single (Radio)</SelectItem>
                                                  <SelectItem value="multiple">Multiple (Checkboxes)</SelectItem>
                                                </SelectContent>
                                              </Select>
                                            </div>
                                          </div>
                                        )}

                                        {newFieldType === "role" && (
                                          <div className="space-y-2">
                                            <Label htmlFor={`field-role-${container.id}`} className="text-xs">
                                              Select Role
                                            </Label>
                                            {roles.length === 0 ? (
                                              <p className="text-xs text-muted-foreground italic">
                                                No roles created yet. Go to Roles tab to create roles first.
                                              </p>
                                            ) : (
                                              <Select value={newFieldRoleId} onValueChange={setNewFieldRoleId}>
                                                <SelectTrigger
                                                  id={`field-role-${container.id}`}
                                                  className="text-foreground"
                                                >
                                                  <SelectValue placeholder="Select a role" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                  {roles.map((role) => (
                                                    <SelectItem key={role.id} value={role.id}>
                                                      {role.title} ({role.category})
                                                    </SelectItem>
                                                  ))}
                                                </SelectContent>
                                              </Select>
                                            )}
                                          </div>
                                        )}

                                        <div className="space-y-2">
                                          <Label className="text-xs">Required for Phases (optional)</Label>
                                          <p className="text-xs text-muted-foreground mb-2">
                                            Select which phases this field should be required for
                                          </p>
                                          {phases.length === 0 ? (
                                            <p className="text-xs text-muted-foreground italic">
                                              No phases created yet. Go to Phases tab to create phases first.
                                            </p>
                                          ) : (
                                            <div className="flex flex-wrap gap-2">
                                              {phases.map((phase) => (
                                                <button
                                                  key={phase.id}
                                                  type="button"
                                                  onClick={() => togglePhaseSelection(phase.id)}
                                                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                                                    selectedPhases.includes(phase.id)
                                                      ? "bg-primary text-white hover:bg-primary/90"
                                                      : "bg-secondary text-foreground hover:bg-secondary/80"
                                                  }`}
                                                >
                                                  {phase.title}
                                                </button>
                                              ))}
                                            </div>
                                          )}
                                        </div>

                                        <Button
                                          onClick={handleCreateField}
                                          disabled={isCreatingField || !newFieldTitle.trim()}
                                          size="sm"
                                          className="w-full"
                                        >
                                          <Plus className="mr-2 h-4 w-4" />
                                          {isCreatingField ? "Creating..." : "Add Field"}
                                        </Button>
                                      </div>

                                      {fields.length === 0 ? (
                                        <div className="text-center py-6 text-sm text-muted-foreground border-2 border-dashed border-border rounded-lg">
                                          No fields yet. Create your first field above.
                                        </div>
                                      ) : (
                                        <div className="space-y-2">
                                          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                            Drag to reorder fields
                                          </p>
                                          {fields.map((field) => {
                                            const isEditingField = editingFieldId === field.id
                                            const fieldPhases = fieldPhaseMappings[field.id] || []
                                            const fieldPhaseNames = phases
                                              .filter((p) => fieldPhases.includes(p.id))
                                              .map((p) => p.title)

                                            return (
                                              <div
                                                key={field.id}
                                                draggable={!isEditingField}
                                                onDragStart={() => handleFieldDragStart(field.id)}
                                                onDragOver={handleFieldDragOver}
                                                onDrop={() => handleFieldDrop(field.id, container.id)}
                                                className={`rounded-lg border p-3 bg-background ${
                                                  draggedFieldId === field.id
                                                    ? "border-primary bg-accent opacity-50"
                                                    : isEditingField
                                                      ? "border-primary"
                                                      : "bg-card hover:border-primary hover:shadow-sm cursor-grab"
                                                }`}
                                              >
                                                {isEditingField ? (
                                                  <div className="space-y-3">
                                                    <Input
                                                      value={editingFieldData.title || ""}
                                                      onChange={(e) =>
                                                        setEditingFieldData({
                                                          ...editingFieldData,
                                                          title: e.target.value,
                                                        })
                                                      }
                                                      placeholder="Field title"
                                                      className="text-foreground"
                                                    />

                                                    {editingFieldData.field_type === "options" &&
                                                      editingFieldData.options_config &&
                                                      typeof editingFieldData.options_config === "object" &&
                                                      "values" in editingFieldData.options_config && (
                                                        <div className="space-y-2">
                                                          <Textarea
                                                            value={editingFieldData.options_config.values.join("\n")}
                                                            onChange={(e) =>
                                                              setEditingFieldData({
                                                                ...editingFieldData,
                                                                options_config: {
                                                                  ...editingFieldData.options_config!,
                                                                  values: e.target.value
                                                                    .split("\n")
                                                                    .map((v) => v.trim())
                                                                    .filter((v) => v),
                                                                },
                                                              })
                                                            }
                                                            placeholder="Options (one per line)"
                                                            className="text-foreground min-h-[60px]"
                                                          />
                                                          <Select
                                                            value={editingFieldData.options_config.selection_type}
                                                            onValueChange={(value: any) =>
                                                              setEditingFieldData({
                                                                ...editingFieldData,
                                                                options_config: {
                                                                  ...editingFieldData.options_config!,
                                                                  selection_type: value,
                                                                },
                                                              })
                                                            }
                                                          >
                                                            <SelectTrigger className="text-foreground">
                                                              <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                              <SelectItem value="single">Single (Radio)</SelectItem>
                                                              <SelectItem value="multiple">
                                                                Multiple (Checkboxes)
                                                              </SelectItem>
                                                            </SelectContent>
                                                          </Select>
                                                        </div>
                                                      )}

                                                    {editingFieldData.field_type === "role" && (
                                                      <div className="space-y-2">
                                                        <Label
                                                          htmlFor={`edit-field-role-${field.id}`}
                                                          className="text-xs"
                                                        >
                                                          Select Role
                                                        </Label>
                                                        {roles.length === 0 ? (
                                                          <p className="text-xs text-muted-foreground italic">
                                                            No roles created yet. Go to Roles tab to create roles first.
                                                          </p>
                                                        ) : (
                                                          <Select
                                                            value={newFieldRoleId}
                                                            onValueChange={setNewFieldRoleId}
                                                          >
                                                            <SelectTrigger
                                                              id={`edit-field-role-${field.id}`}
                                                              className="text-foreground"
                                                            >
                                                              <SelectValue placeholder="Select a role" />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                              {roles.map((role) => (
                                                                <SelectItem key={role.id} value={role.id}>
                                                                  {role.title} ({role.category})
                                                                </SelectItem>
                                                              ))}
                                                            </SelectContent>
                                                          </Select>
                                                        )}
                                                      </div>
                                                    )}

                                                    <div className="space-y-2">
                                                      <Label className="text-xs">Required for Phases</Label>
                                                      {phases.length === 0 ? (
                                                        <p className="text-xs text-muted-foreground italic">
                                                          No phases available
                                                        </p>
                                                      ) : (
                                                        <div className="flex flex-wrap gap-2">
                                                          {phases.map((phase) => (
                                                            <button
                                                              key={phase.id}
                                                              type="button"
                                                              onClick={() => togglePhaseSelection(phase.id)}
                                                              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                                                                selectedPhases.includes(phase.id)
                                                                  ? "bg-primary text-white hover:bg-primary/90"
                                                                  : "bg-secondary text-foreground hover:bg-secondary/80"
                                                              }`}
                                                            >
                                                              {phase.title}
                                                            </button>
                                                          ))}
                                                        </div>
                                                      )}
                                                    </div>

                                                    <div className="flex gap-2">
                                                      <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => handleSaveEditField(field.id, container.id)}
                                                        className="text-primary hover:bg-accent hover:text-accent-foreground"
                                                      >
                                                        <Check className="mr-1 h-4 w-4" />
                                                        Save
                                                      </Button>
                                                      <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={handleCancelEditField}
                                                        className="text-muted-foreground hover:bg-secondary"
                                                      >
                                                        <X className="mr-1 h-4 w-4" />
                                                        Cancel
                                                      </Button>
                                                    </div>
                                                  </div>
                                                ) : (
                                                  <div className="flex items-start justify-between">
                                                    <div className="flex items-start gap-2 flex-1">
                                                      <GripVertical className="h-4 w-4 text-muted-foreground mt-0.5" />
                                                      <div className="flex-1">
                                                        <p className="font-medium text-foreground">{field.title}</p>
                                                        <p className="text-xs text-muted-foreground mt-1">
                                                          Type: {field.field_type.replace(/_/g, " ")} • Position:{" "}
                                                          {field.position}
                                                          {field.field_type === "options" &&
                                                            field.options_config &&
                                                            typeof field.options_config === "object" &&
                                                            "values" in field.options_config && (
                                                              <>
                                                                {" "}
                                                                • {field.options_config.selection_type} selection •{" "}
                                                                {field.options_config.values.length} options
                                                              </>
                                                            )}
                                                        </p>
                                                        {field.field_type === "options" &&
                                                          field.options_config &&
                                                          typeof field.options_config === "object" &&
                                                          "values" in field.options_config && (
                                                            <p className="text-xs text-muted-foreground mt-1">
                                                              {field.options_config.values.join(", ")}
                                                            </p>
                                                          )}
                                                        {field.field_type === "role" &&
                                                          field.options_config &&
                                                          typeof field.options_config === "object" &&
                                                          "role_id" in field.options_config && (
                                                            <p className="text-xs text-muted-foreground mt-1">
                                                              Role:{" "}
                                                              {roles.find((r) => r.id === (field.options_config as { role_id: string }).role_id)
                                                                ?.title || "Unknown"}
                                                            </p>
                                                          )}
                                                        {fieldPhaseNames.length > 0 && (
                                                          <div className="mt-2 flex flex-wrap gap-1">
                                                            <span className="text-xs text-muted-foreground">
                                                              Required for:
                                                            </span>
                                                            {fieldPhaseNames.map((name, idx) => (
                                                              <span
                                                                key={idx}
                                                                className="inline-block px-2 py-0.5 bg-primary/10 text-primary rounded text-xs"
                                                              >
                                                                {name}
                                                              </span>
                                                            ))}
                                                          </div>
                                                        )}
                                                      </div>
                                                    </div>
                                                    <div className="flex gap-1">
                                                      <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => handleStartEditField(field)}
                                                        className="h-8 w-8 hover:bg-secondary"
                                                      >
                                                        <Pencil className="h-3 w-3" />
                                                      </Button>
                                                      <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        onClick={() => handleDeleteField(field.id, container.id)}
                                                        className="h-8 w-8 text-destructive hover:bg-destructive/10"
                                                      >
                                                        <Trash2 className="h-3 w-3" />
                                                      </Button>
                                                    </div>
                                                  </div>
                                                )}
                                              </div>
                                            )
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {isExpanded && renderContainerTree(container.id, depth + 1)}
                                </div>
                              )
                            })}
                          </div>
                        )
                      }

                      return renderContainerTree(null)
                    })()}
                  </div>
                )}
              </div>
            </section>
          </TabsContent>

          <TabsContent value="roles" className="space-y-6">
            {/* Use semantic colors for sections */}
            <section className="rounded-lg bg-card p-6 shadow-sm">
              <h2 className="text-xl font-semibold text-foreground">Portfolio Roles</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Define roles for portfolio management with category and classification. Internal/external and FTE cost are set per stakeholder.
              </p>

              <div className="mt-6 space-y-4">
                <div className="rounded-lg border-2 mb-12 border-dashed border-primary/20 p-4">
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="space-y-2">
                        <Label htmlFor="role-title">Role Title</Label>
                        <Input
                          id="role-title"
                          value={newRoleTitle}
                          onChange={(e) => setNewRoleTitle(e.target.value)}
                          placeholder="e.g., Project Manager, Developer"
                          className="text-foreground"
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              handleCreateRole()
                            }
                          }}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="role-category">Category</Label>
                        <Select value={newRoleCategory} onValueChange={(value: any) => setNewRoleCategory(value)}>
                          <SelectTrigger id="role-category" className="text-foreground">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Business">Business</SelectItem>
                            <SelectItem value="IT">IT</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="role-classification">Classification</Label>
                        <Select
                          value={newRoleClassification}
                          onValueChange={(value: any) => setNewRoleClassification(value)}
                        >
                          <SelectTrigger id="role-classification" className="text-foreground">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="SinglePerson">Single Person</SelectItem>
                            <SelectItem value="MultiPerson">Multi Person</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <Button onClick={handleCreateRole} disabled={isCreatingRole || !newRoleTitle.trim()}>
                      <Plus className="mr-2 h-4 w-4" />
                      {isCreatingRole ? "Creating..." : "Add Role"}
                    </Button>
                  </div>
                </div>

                {isLoadingRoles ? (
                  <div className="py-8 text-center text-muted-foreground">Loading roles...</div>
                ) : roles.length === 0 && !isCreatingRole ? (
                  <div className="rounded-lg border-2 border-dashed border-border py-12 text-center">
                    <p className="text-sm text-muted-foreground">No roles yet. Create your first role above.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Existing Roles</p>
                    {roles.map((role) => {
                      const isEditing = editingRoleId === role.id

                      return (
                        <div
                          key={role.id}
                          className={`flex items-center justify-between rounded-lg border p-4 transition-all ${
                            isEditing ? "border-primary" : "border-border hover:border-primary/50 hover:shadow-sm"
                          }`}
                        >
                          {isEditing ? (
                            <div className="flex-1 space-y-3">
                              <Input
                                value={editingRoleData.title || ""}
                                onChange={(e) =>
                                  setEditingRoleData({
                                    ...editingRoleData,
                                    title: e.target.value,
                                  })
                                }
                                placeholder="Role title"
                                className="text-foreground"
                              />
                              <div className="grid grid-cols-2 gap-3">
                                <Select
                                  value={editingRoleData.category}
                                  onValueChange={(value: any) =>
                                    setEditingRoleData({
                                      ...editingRoleData,
                                      category: value,
                                    })
                                  }
                                >
                                  <SelectTrigger className="text-foreground">
                                    <SelectValue placeholder="Category" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="Business">Business</SelectItem>
                                    <SelectItem value="IT">IT</SelectItem>
                                  </SelectContent>
                                </Select>
                                <Select
                                  value={editingRoleData.classification}
                                  onValueChange={(value: any) =>
                                    setEditingRoleData({
                                      ...editingRoleData,
                                      classification: value,
                                    })
                                  }
                                >
                                  <SelectTrigger className="text-foreground">
                                    <SelectValue placeholder="Classification" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="SinglePerson">Single Person</SelectItem>
                                    <SelectItem value="MultiPerson">Multi Person</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="flex gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleSaveEditRole(role.id)}
                                  className="text-primary hover:bg-accent hover:text-accent-foreground"
                                >
                                  <Check className="mr-1 h-4 w-4" />
                                  Save
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={handleCancelEditRole}
                                  className="text-muted-foreground hover:bg-secondary"
                                >
                                  <X className="mr-1 h-4 w-4" />
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex-1">
                                <p className="font-medium text-foreground">{role.title}</p>
                                <div className="mt-1 flex gap-2">
                                  <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                                    {role.category}
                                  </span>
                                  <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                                    {role.classification === "SinglePerson" ? "Single Person" : "Multi Person"}
                                  </span>
                                </div>
                              </div>
                              <div className="flex gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleStartEditRole(role)}
                                  className="hover:bg-secondary"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleDeleteRole(role.id)}
                                  className="text-destructive hover:bg-destructive/10"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </section>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  )
}
