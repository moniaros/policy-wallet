export function saveCalendar(file: string, name: string) {
    const link = document.createElement("a")
    link.href = URL.createObjectURL(new Blob([file], { type: "text/calendar;charset=utf-8" }))
    link.download = name
    document.body.append(link)
    try {
        link.click()
    } finally {
        link.remove()
        setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    }
}
