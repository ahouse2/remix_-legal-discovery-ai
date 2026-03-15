import React from 'react';
import { ExternalLink, BookOpen, FileText, Calendar, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const LA_RESOURCES = [
  {
    title: 'Self-Help Center',
    description: 'Divorce, custody, and family law guides.',
    url: 'https://www.lacourt.org/selfhelp/selfhelp.aspx',
    icon: BookOpen
  },
  {
    title: 'Court Forms',
    description: 'Access all LASC and Judicial Council forms.',
    url: 'https://www.lacourt.org/forms/all',
    icon: FileText
  },
  {
    title: 'Case Summary',
    description: 'Check docket info and case status.',
    url: 'https://www.lacourt.org/casesummary/ui/index.aspx',
    icon: ShieldCheck
  },
  {
    title: 'E-Filing',
    description: 'Electronic filing resources and portals.',
    url: 'https://www.lacourt.org/division/efiling/efiling.aspx',
    icon: ExternalLink
  },
  {
    title: 'Court Calendar',
    description: 'View daily calendars and hearing times.',
    url: 'https://www.lacourt.org/onlineservices/onlineservices.aspx',
    icon: Calendar
  }
];

export default function JurisdictionResources() {
  return (
    <Card className="bg-slate-900 border-slate-800">
      <CardHeader>
        <CardTitle className="text-sm font-medium text-slate-200 flex items-center gap-2">
          <ExternalLink className="h-4 w-4 text-emerald-500" />
          Jurisdiction Resources
        </CardTitle>
        <p className="text-[10px] text-slate-500 italic">
          Defaulting to LA Superior Court. Ask the AI team for other jurisdictions.
        </p>
      </CardHeader>
      <CardContent className="grid gap-3">
        {LA_RESOURCES.map((resource) => (
          <a
            key={resource.title}
            href={resource.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-start gap-3 p-2 rounded-lg hover:bg-slate-800 transition-colors"
          >
            <div className="mt-1 p-1.5 rounded bg-slate-800 group-hover:bg-slate-700">
              <resource.icon className="h-3.5 w-3.5 text-slate-400 group-hover:text-emerald-400" />
            </div>
            <div>
              <div className="text-xs font-medium text-slate-300 group-hover:text-white flex items-center gap-1">
                {resource.title}
                <ExternalLink className="h-2.5 w-2.5 opacity-0 group-hover:opacity-100" />
              </div>
              <p className="text-[10px] text-slate-500 leading-tight">
                {resource.description}
              </p>
            </div>
          </a>
        ))}
      </CardContent>
    </Card>
  );
}
