import React, { useState } from 'react';
import { useCases } from '@/context/CasesContext';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Briefcase, Plus, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function CaseSelector() {
  const { activeCase, setActiveCase, cases, createCase } = useCases();
  const [newCaseName, setNewCaseName] = useState('');
  const [newCaseDesc, setNewCaseDesc] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const handleCreateCase = async () => {
    if (!newCaseName.trim()) return;
    await createCase(newCaseName, newCaseDesc);
    setNewCaseName('');
    setNewCaseDesc('');
    setIsDialogOpen(false);
  };

  return (
    <div className="flex items-center gap-2">
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DropdownMenu>
          <DropdownMenuTrigger className={cn(buttonVariants({ variant: "outline" }), "w-[200px] justify-between border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white")}>
            <span className="flex items-center gap-2 truncate">
              <Briefcase className="h-4 w-4" />
              {activeCase ? activeCase.name : 'Select Case'}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-[200px] bg-zinc-900 border-zinc-800 text-zinc-300">
            <DropdownMenuGroup>
              <DropdownMenuLabel>My Cases</DropdownMenuLabel>
              <DropdownMenuSeparator className="bg-zinc-800" />
              {cases.map((c) => (
                <DropdownMenuItem
                  key={c.id}
                  onClick={() => setActiveCase(c)}
                  className="flex items-center justify-between cursor-pointer hover:bg-zinc-800 focus:bg-zinc-800"
                >
                  <span className="truncate">{c.name}</span>
                  {activeCase?.id === c.id && <Check className="h-4 w-4 text-emerald-500" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator className="bg-zinc-800" />
            <DropdownMenuItem 
              onClick={() => {
                setIsDialogOpen(true);
              }}
              className="cursor-pointer hover:bg-zinc-800 focus:bg-zinc-800 text-indigo-400"
            >
              <Plus className="h-4 w-4 mr-2" />
              New Case
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DialogContent className="bg-zinc-900 border-zinc-800 text-zinc-100">
          <DialogHeader>
            <DialogTitle>Create New Case</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Create a new case to organize your files and analysis.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="name" className="text-right text-zinc-300">
                Name
              </Label>
              <Input
                id="name"
                value={newCaseName}
                onChange={(e) => setNewCaseName(e.target.value)}
                className="col-span-3 bg-zinc-800 border-zinc-700 text-zinc-100"
                placeholder="e.g. Smith v. Jones"
              />
            </div>
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="desc" className="text-right text-zinc-300">
                Description
              </Label>
              <Input
                id="desc"
                value={newCaseDesc}
                onChange={(e) => setNewCaseDesc(e.target.value)}
                className="col-span-3 bg-zinc-800 border-zinc-700 text-zinc-100"
                placeholder="Optional description"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)} className="border-zinc-700 text-zinc-300 hover:bg-zinc-800">Cancel</Button>
            <Button onClick={handleCreateCase} className="bg-indigo-600 hover:bg-indigo-700 text-white">Create Case</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
