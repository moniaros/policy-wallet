"use client"

interface InsuredPeopleCardProps {
    names: string[]
    copy: {
        insuredPeople: string
        noInsuredPeople: string
    }
}

/** Everyone the policy covers, deduplicated from the extracted data. */
export function InsuredPeopleCard({ names, copy }: InsuredPeopleCardProps) {
    return (
        <div>
            <h3 className="mb-3 text-body font-semibold text-foreground">
                {copy.insuredPeople}
            </h3>

            {names.length === 0 ? (
                <p className="text-sm text-muted-foreground">{copy.noInsuredPeople}</p>
            ) : (
                <ul className="flex flex-wrap gap-2">
                    {names.map((name) => (
                        <li
                            key={name}
                            className="rounded-full bg-muted px-3 py-1.5 text-sm font-medium text-foreground"
                        >
                            {name}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
