'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRequestScope } from '@/hooks/use-request-scope';
import Workspace from './workspace';
import MembersPanel from './members-panel';
import EmployeeWorkspace from './employee-workspace';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogAction,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog';
import { Building2, Plus, Pencil, Package, Users, ChevronDown } from 'lucide-react';
import { CafeSetup, DeviceLevelControl, OwnerPinReset, type CafeSession } from './cafe-access';
type Company = { id: string; name: string; role: string; pins?: boolean; canSetUp?: boolean };
const NO_DEVICE: CafeSession = { device: null, freshPassword: false };

export default function CompanyPortal({ email }: { email: string }) {
  const [companies, setCompanies] = useState<Company[]>([]),
    [active, setActive] = useState(''),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [form, setForm] = useState<'create' | 'rename' | null>(null),
    [name, setName] = useState(''),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [pending, setPending] = useState(''),
    [membersOpen, setMembersOpen] = useState(false),
    [session, setSession] = useState<CafeSession>(NO_DEVICE),
    [setupOpen, setSetupOpen] = useState(false),
    // Café accounts on (step S6): PIN setup can't be skipped and invitations are hidden.
    [cafeAccounts, setCafeAccounts] = useState(false);
  const createId = useRef(''),
    saving = useRef(false);
  const preference = 'pantry-company:' + email;
  const beginRequest = useRequestScope(email);
  const loadData = useCallback(() => {
    const currentRequest = beginRequest();
    return fetch('/api/companies')
      .then(async (response) => {
        const data = (await response.json()) as {
          companies: Company[];
          session?: CafeSession;
          cafeAccounts?: boolean;
          error?: string;
        };
        if (!response.ok) throw new Error(data.error);
        return data;
      })
      .then((data) => {
        if (!currentRequest()) return;
        setCompanies(data.companies);
        setSession(data.session ?? NO_DEVICE);
        setCafeAccounts(data.cafeAccounts === true);
        let saved = new URLSearchParams(location.search).get('company') || '';
        if (!saved)
          try {
            saved = localStorage.getItem(preference) || '';
          } catch {}
        setActive(
          data.companies.find((company) => company.id === saved)?.id || data.companies[0]?.id || '',
        );
        if (!data.companies.length) {
          setForm('create');
          createId.current = crypto.randomUUID();
        }
      })
      .catch((error) => {
        if (currentRequest()) setError((error as Error).message);
      })
      .finally(() => {
        if (currentRequest()) setLoading(false);
      });
  }, [preference, beginRequest]);
  function load() {
    setLoading(true);
    setError('');
    return loadData();
  }
  useEffect(() => {
    void loadData();
  }, [loadData]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function switchCompany(id: string) {
    setActive(id);
    setDirty(false);
    setPending('');
    try {
      localStorage.setItem(preference, id);
    } catch {}
    // An address that names a café follows the choice, so refreshing keeps it.
    const url = new URL(location.href);
    if (url.searchParams.has('company')) {
      url.searchParams.set('company', id);
      history.replaceState(null, '', url.pathname + url.search);
    }
  }
  function openCreate() {
    createId.current = crypto.randomUUID();
    setName('');
    setError('');
    setForm('create');
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: form,
          id: form === 'create' ? createId.current : active,
          name,
        }),
      });
      const d = (await r.json()) as { company: Company; error?: string };
      if (!r.ok) throw new Error(d.error);
      setCompanies((c) => [...c.filter((x) => x.id !== d.company.id), d.company]);
      if (form === 'create' && dirty) setPending(d.company.id);
      else switchCompany(d.company.id);
      setForm(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  const current = companies.find((c) => c.id === active);
  function chooseCompany(id: string) {
    if (id === active) return;
    if (dirty) setPending(id);
    else switchCompany(id);
  }
  function openRename() {
    if (!current) return;
    setName(current.name);
    setError('');
    setForm('rename');
  }
  // Managers and owners get the company controls inside the workspace header.
  const companyMenu = current && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="company-menu-trigger" disabled={busy}>
          <Building2 size={16} />
          <span>{current.name}</span>
          <ChevronDown size={14} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="company-menu">
        <DropdownMenuLabel>Your companies</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={active} onValueChange={chooseCompany}>
          {companies.map((c) => (
            <DropdownMenuRadioItem value={c.id} key={c.id}>
              {c.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {current.role === 'owner' && !session.device && (
          <DropdownMenuItem onSelect={openRename}>
            <Pencil size={15} />
            Rename company
          </DropdownMenuItem>
        )}
        {!session.device && (
          <>
            <DropdownMenuItem onSelect={() => setMembersOpen(true)}>
              <Users size={15} />
              Members & ownership
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={openCreate}>
              <Plus size={15} />
              New company
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const headerControls = !loading && current && current.role !== 'employee';
  // A café device shows its level with Unlock or Lock; the server decides the level.
  const deviceControl = session.device && current && (
    <DeviceLevelControl companyId={active} session={session} onChanged={() => void loadData()} />
  );
  // Opened from an Owner PIN reset email: choose the new Owner PIN first.
  if (!loading && current && session.pinResetUntil && current.canSetUp && current.pins)
    return (
      <OwnerPinReset
        companyId={current.id}
        companyName={current.name}
        onDone={() => void loadData()}
      />
    );
  // The café's owner account signed in with its password sets up PINs and this device. Once
  // the café has PINs that is the only way past Staff, so it isn't skippable. With café
  // accounts on (step S6) a café without PINs sets them up now too, new or existing.
  const setupRequired = !!current?.pins || cafeAccounts;
  if (!loading && current && !session.device && current.canSetUp && (setupRequired || setupOpen))
    return (
      <CafeSetup
        companyId={current.id}
        companyName={current.name}
        hasPins={!!current.pins}
        freshPassword={session.freshPassword}
        email={email}
        onCancel={setupRequired ? undefined : () => setSetupOpen(false)}
      />
    );
  return (
    <>
      {/* A café device shows its café in the staff screen's own header. */}
      {!headerControls && !session.device && (
        <div className="company-bar">
          <div className="company-control">
            <Building2 size={19} />
            <label htmlFor="company-switch">Company</label>
            <Select
              value={active}
              disabled={loading || busy}
              onValueChange={(id) => {
                if (id !== active) {
                  if (dirty) setPending(id);
                  else switchCompany(id);
                }
              }}
            >
              <SelectTrigger id="company-switch" className="company-select">
                <SelectValue placeholder="Choose a company" />
              </SelectTrigger>
              <SelectContent>
                {companies.map((c) => (
                  <SelectItem value={c.id} key={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="company-actions">
            {current?.role === 'owner' && !session.device && (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setName(current.name);
                  setError('');
                  setForm('rename');
                }}
              >
                <Pencil size={15} />
                Rename
              </Button>
            )}
            {!session.device && (
              <Button variant="outline" disabled={loading || busy} onClick={openCreate}>
                <Plus size={16} />
                New company
              </Button>
            )}
          </div>
        </div>
      )}
      {loading ? (
        <div className="empty" role="status">
          Loading your companies…
        </div>
      ) : current ? (
        <>
          {current.role === 'employee' && !session.device && (
            <details className="membership-details">
              <summary>Members & ownership</summary>
              <MembersPanel
                key={active}
                companyId={active}
                owner={false}
                invitations={!cafeAccounts}
              />
            </details>
          )}
          <Dialog open={membersOpen} onOpenChange={setMembersOpen}>
            <DialogContent className="order-dialog members-dialog">
              <DialogTitle>Members & ownership</DialogTitle>
              <DialogDescription>
                Who can use {current.name}, and what each person can do.
              </DialogDescription>
              <MembersPanel
                key={active}
                companyId={active}
                owner={current.role === 'owner'}
                invitations={!cafeAccounts}
              />
            </DialogContent>
          </Dialog>
          {current.role === 'employee' ? (
            <EmployeeWorkspace
              key={active}
              companyId={active}
              companyName={current.name}
              email={email}
              onDirtyChange={setDirty}
              deviceControl={deviceControl}
            />
          ) : (
            <Workspace
              key={active}
              email={email}
              companyId={active}
              companyName={current.name}
              companyMenu={companyMenu}
              role={current.role}
              onDirtyChange={setDirty}
              cafeSession={session}
              deviceControl={deviceControl}
              onCafeSetup={() => setSetupOpen(true)}
              onAccessChanged={() => void loadData()}
            />
          )}
        </>
      ) : (
        <main>
          <div className="empty">
            <Package size={35} />
            <h1>Welcome to Pantrack.</h1>
            <p>Create your company's workspace to start saving products and preparing orders.</p>
            <Button onClick={openCreate}>Create company</Button>
            <p>Signed in as {email}</p>
            <a href="/auth/signout" target="_top">
              Sign out
            </a>
          </div>
        </main>
      )}
      {error && !form && (
        <div className="error" role="alert">
          {error}
          <Button variant="ghost" onClick={() => void load()}>
            Retry
          </Button>
        </div>
      )}
      <Dialog
        open={!!form}
        onOpenChange={(open) => {
          if (!open && !busy) setForm(null);
        }}
      >
        <DialogContent className="order-dialog">
          <DialogTitle>
            {form === 'create' ? 'Create a company workspace' : 'Rename company'}
          </DialogTitle>
          <DialogDescription>
            {form === 'create'
              ? 'This company gets its own catalog and order history. Only your signed-in account has access.'
              : 'Your saved products and orders stay with this company.'}
          </DialogDescription>
          <form className="product-form" onSubmit={save}>
            <label>
              Company name
              <Input
                autoFocus
                required
                maxLength={100}
                placeholder="e.g. Astoria Coffee House"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {form === 'create' && (
              <p>Includes 12 clearly labeled sample products to try the ordering workflow.</p>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? 'Saving…' : form === 'create' ? 'Create company' : 'Save name'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!pending} onOpenChange={(open) => !open && setPending('')}>
        <AlertDialogContent>
          <AlertDialogTitle>Switch company?</AlertDialogTitle>
          <AlertDialogDescription>
            Unfinished entries will be cleared. A waste save awaiting confirmation stays in this
            browser tab for its original company; return there to retry it. Saved products and
            orders remain in their company.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay here</AlertDialogCancel>
            <AlertDialogAction onClick={() => switchCompany(pending)}>
              Switch company
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
