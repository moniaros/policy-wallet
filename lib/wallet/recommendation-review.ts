/** A missing policy is not proof that the customer is uninsured. */
export function reviewBeforeWarning(rec: {
    ruleId: string | null
    gapValidationState?: string | null
    riskStatus?: string | null
}, profileOnly: boolean) {
    const motor = rec.ruleId === "risk:motor_liability" || rec.ruleId === "vehicles_no_motor"
    const compulsory = motor || rec.ruleId === "risk:boat_liability"
    const checkFirst = (profileOnly || compulsory) && rec.riskStatus === "protection_gap" &&
        rec.gapValidationState !== "validated" && rec.gapValidationState !== "confirmed"
    return { motor, compulsory, checkFirst }
}
