export function displayEmployeeCode(employeeCode, profileId) {
    const savedCode = String(employeeCode || "").trim();
    if (savedCode) return savedCode;

    const compactId = String(profileId || "").replaceAll("-", "").toUpperCase();
    return compactId ? `EMP-${compactId.slice(0, 6)}` : "EMP-UNASSIGNED";
}
