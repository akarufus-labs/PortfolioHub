import { createClient } from "@/lib/db/client"

// The FTE cost per year belongs to the stakeholder. resources.cost_per_fte is kept in
// sync as a mirror, so resources staffed by the stakeholder always carry their rate.
export async function saveStakeholderFteCost(stakeholderId: string, fteCostPerYear: number | null) {
  const db = createClient()

  const { error: stakeholderError } = await db
    .from("stakeholders")
    .update({ fte_cost_per_year: fteCostPerYear })
    .eq("id", stakeholderId)
  if (stakeholderError) console.error("Error updating stakeholder fte_cost_per_year:", stakeholderError)

  const { error: resourcesError } = await db
    .from("resources")
    .update({ cost_per_fte: fteCostPerYear })
    .eq("stakeholder_id", stakeholderId)
  if (resourcesError) console.error("Error updating resource cost_per_fte:", resourcesError)
}

// Effective price per FTE per year of a resource: the assigned stakeholder's rate,
// falling back to the resource's own value when no stakeholder (or no rate) is set
export function getEffectiveFteCost(
  resourceCostPerFte: number | null | undefined,
  stakeholder: { fte_cost_per_year?: number | null } | undefined,
): number | null {
  return stakeholder?.fte_cost_per_year ?? resourceCostPerFte ?? null
}
