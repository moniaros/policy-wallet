"use client"

import { useEffect, useId, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Check, ChevronRight, Globe, Menu, X } from "lucide-react"
import { ThemeToggle } from "@/components/ThemeToggle"
import { NavDisclosure, SolutionsDropdown } from "@/components/landing/SolutionsDropdown"
import { localizeHref, authHref, greekCounterpart, englishCounterpart } from "@/lib/seo/locale-links"
import { normalizeHeaderPath } from "@/lib/nav/header-path"
import { PRIMARY_CTA, PUBLIC_NAV_ITEMS, SECONDARY_CTA, SKIP_LINK_TARGET_ID } from "@/lib/nav/public-nav"
import { quoteHref } from "@/lib/intelligence/quotes"
import styles from "./header.module.css"

interface PublicHeaderProps {
    locale: "el" | "en"
    audience?: "policyholder" | "agent"
    ctaSource?: string
    onPrimaryCtaClick?: () => void
}

export function PublicHeader({ locale, audience = "policyholder", ctaSource, onPrimaryCtaClick }: PublicHeaderProps) {
    const isGreek = locale === "el"
    const t = (el: string, en: string) => (isGreek ? el : en)
    const professional = audience === "agent"
    const path = normalizeHeaderPath(usePathname())
    const elPath = greekCounterpart(path)
    const pricingQuery = professional ? "?audience=agent" : ""
    const languageQuery = elPath === "/pricing" ? pricingQuery : ""
    const languageNames = { el: "Ελληνικά", en: "English" }
    const languages = [
        { code: "el", text: languageNames.el, href: elPath + languageQuery },
        { code: "en", text: languageNames.en, href: englishCounterpart(elPath) + languageQuery },
    ]
    const signupHref = professional ? "/auth/signup?role=agent" : PRIMARY_CTA.href
    const source = ctaSource && encodeURIComponent(ctaSource)
    const isIntelligence = elPath === "/intelligence"
    const primaryHref = isIntelligence
        ? quoteHref(locale, "intelligence-agency")
        : authHref(source ? `${signupHref}&source=${source}` : signupHref, locale)
    const secondaryHref = isIntelligence
        ? authHref("/auth/signin?callbackUrl=%2Fmarket-desk", locale)
        : authHref(source ? `${SECONDARY_CTA.href}?source=${source}_login` : SECONDARY_CTA.href, locale)
    const [open, setOpen] = useState(false)
    const menuId = useId()
    const dialogRef = useRef<HTMLDialogElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const closeRef = useRef<HTMLButtonElement>(null)
    const closeMenu = () => setOpen(false)

    useEffect(() => {
        if (!open) return
        const dialog = dialogRef.current!
        const trigger = triggerRef.current!
        dialog.showModal()
        closeRef.current?.focus({ preventScroll: true })
        const observer = new ResizeObserver(() => {
            if (!trigger.getClientRects().length) setOpen(false)
        })
        observer.observe(trigger)
        return () => {
            observer.disconnect()
            dialog.close()
            if (trigger.getClientRects().length) trigger.focus({ preventScroll: true })
        }
    }, [open])

    const brand = (
        <Link href={localizeHref("/", locale)} className={styles.brand} onClick={closeMenu}
            aria-label={t("PolicyWallet — αρχική", "PolicyWallet — home")}>
            <span aria-hidden />PolicyWallet
        </Link>
    )
    const login = <Link href={secondaryHref} className={styles.login} onClick={closeMenu}>{SECONDARY_CTA.label[locale]}</Link>
    const signup = (
        <Link href={primaryHref} className={styles.signup} onClick={() => {
            onPrimaryCtaClick?.()
            closeMenu()
        }}>
            {isIntelligence ? t("Προσφορά", "Get a quote") : PRIMARY_CTA.label[locale]}
        </Link>
    )
    const navigation = (mobile: boolean) => (
        <nav className={mobile ? styles.mobileNav : styles.desktopNav} aria-label={t("Κύρια πλοήγηση", "Main navigation")}>
            {PUBLIC_NAV_ITEMS.map(item => {
                if (item.kind === "dropdown") {
                    return <SolutionsDropdown key={item.key} language={locale} label={item.label[locale]}
                        currentPath={elPath} onNavigate={mobile ? closeMenu : undefined} />
                }
                const href = item.href === "/pricing" ? item.href + pricingQuery : item.href
                return (
                    <Link key={item.key} href={localizeHref(href, locale)}
                        aria-current={elPath === item.href ? "page" : elPath.startsWith(item.href + "/") ? "location" : undefined}
                        onClick={closeMenu}>
                        {item.label[locale]}
                        {mobile && <ChevronRight size={19} aria-hidden />}
                    </Link>
                )
            })}
        </nav>
    )
    const languageLabel = t("Γλώσσα", "Language")
    const preferences = (
        <div className={styles.preferences}>
            <div className={styles.languages} role="group" aria-label={languageLabel}>
                {languages.map(({ code, text, href }) => (
                    <Link key={code} href={href} lang={code} hrefLang={code} onClick={closeMenu}
                        aria-current={code === locale ? "true" : undefined}>
                        {text}{code === locale && <Check size={16} aria-hidden />}
                    </Link>
                ))}
            </div>
            <div className={styles.theme}>
                <span>{t("Θέμα", "Theme")}</span>
                <ThemeToggle ariaLabel={t("Εναλλαγή θέματος", "Toggle theme")} />
            </div>
        </div>
    )

    return (
        <>
            <a href={`#${SKIP_LINK_TARGET_ID}`} className={styles.skip}>
                {t("Μετάβαση στο περιεχόμενο", "Skip to content")}
            </a>
            <header lang={locale} className={`pw-public-header ${styles.header}`}>
                <div className={styles.bar}>
                    {brand}
                    {navigation(false)}
                    <div className={styles.actions}>
                        <NavDisclosure name={`${languageLabel} · ${languageNames[locale]}`}
                            variant="language" label={<><Globe size={20} aria-hidden />{t("ΕΛ", "EN")}</>}>
                            {preferences}
                        </NavDisclosure>
                        {login}
                        {signup}
                        <button className={styles.menuButton} ref={triggerRef} type="button"
                            onClick={() => setOpen(true)} aria-label={t("Άνοιγμα μενού", "Open menu")}
                            aria-controls={open ? menuId : undefined} aria-haspopup="dialog" aria-expanded={open}>
                            <Menu size={25} aria-hidden />
                        </button>
                    </div>
                </div>
            </header>
            {open && (
                <dialog ref={dialogRef} id={menuId} lang={locale} className={styles.drawer}
                    aria-label={t("Μενού", "Menu")} onCancel={closeMenu}
                    onClick={event => { if (event.target === event.currentTarget) closeMenu() }}>
                    <div className={styles.sheet}>
                        <div className={styles.bar}>
                            {brand}
                            {login}
                            <button ref={closeRef} type="button" className={styles.menuButton}
                                aria-label={t("Κλείσιμο μενού", "Close menu")} onClick={closeMenu}>
                                <X size={25} aria-hidden />
                            </button>
                        </div>
                        <div className={styles.scroll}>
                            {navigation(true)}
                            {preferences}
                        </div>
                        <div className={styles.bottom}>{signup}</div>
                    </div>
                </dialog>
            )}
        </>
    )
}
