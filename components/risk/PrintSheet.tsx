/** Prints one element of a page and nothing around it: not the menu, not the forms. */
export function PrintSheet({ id }: { id: string }) {
    return <style>{`@media print {
        @page { margin: 16mm }
        body:has(#${id}) *:not(:has(#${id})):not(#${id}):not(#${id} *) { display:none!important }
        body:has(#${id}), body *:has(#${id}) { display:block!important; height:auto!important; min-height:0!important; overflow:visible!important; padding:0!important; margin:0!important; transform:none!important; background:#fff!important }
        #${id} { box-shadow:none; padding:0; border:0; print-color-adjust:exact }
        #${id} tr, #${id} li { break-inside:avoid }
        #${id} h2, #${id} h3 { break-after:avoid }
    }`}</style>
}
