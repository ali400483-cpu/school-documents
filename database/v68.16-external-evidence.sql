-- V68.16: external source collections, private indexed contents and internal assessments.
-- Additive; does not alter existing evidence behavior or publish any file.
create table public.sd_external_folders (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.sd_schools(id),
 name text not null check(length(btrim(name)) between 1 and 180),
 kind text not null check(kind in ('local','drive')),
 drive_id text check(drive_id ~ '^[A-Za-z0-9_-]{10,180}$'),
 archived boolean not null default false,
 created_by uuid default auth.uid() references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 last_sync_at timestamptz,
 unique(school_id,id),
 check((kind='drive')=(drive_id is not null))
);
create unique index sd_external_drive_unique on public.sd_external_folders(school_id,drive_id) where kind='drive' and not archived;
create table public.sd_external_files (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null,
 folder_id uuid not null,
 relative_path text not null check(length(relative_path) between 1 and 800),
 file_name text not null check(length(file_name) between 1 and 255),
 drive_file_id text,
 content_sha256 text not null check(content_sha256 ~ '^[a-f0-9]{64}$'),
 object_path text not null check(split_part(object_path,'/',1)=school_id::text and split_part(object_path,'/',2)=folder_id::text),
 mime_type text not null,
 file_size bigint not null check(file_size between 1 and 52428800),
 index_state text not null check(index_state in ('read','partial','unreadable')),
 pages jsonb not null default '[]' check(jsonb_typeof(pages)='array' and jsonb_array_length(pages)<=100 and octet_length(pages::text)<=1000000),
 present boolean not null default true,
 indexed_at timestamptz not null default now(),
 unique(school_id,id),
 unique(school_id,folder_id,relative_path),
 foreign key(school_id,folder_id) references public.sd_external_folders(school_id,id)
);
create index sd_external_file_hash on public.sd_external_files(school_id,content_sha256);
create index sd_external_file_active on public.sd_external_files(school_id,folder_id,present);
create table public.sd_external_assessments (
 school_id uuid not null,
 element_id uuid not null,
 file_id uuid not null,
 content_sha256 text not null,
 criterion_hash text not null,
 engine_version text not null,
 result jsonb not null check(jsonb_typeof(result)='object' and octet_length(result::text)<=20000),
 assessed_at timestamptz not null default now(),
 primary key(school_id,element_id,file_id),
 foreign key(school_id,element_id) references public.sd_elements(school_id,id) on delete cascade,
 foreign key(school_id,file_id) references public.sd_external_files(school_id,id) on delete cascade
);
alter table public.sd_evidence add column external_content_sha256 text check(external_content_sha256 is null or external_content_sha256 ~ '^[a-f0-9]{64}$');
create unique index sd_evidence_external_hash_unique on public.sd_evidence(school_id,element_id,external_content_sha256) where external_content_sha256 is not null;
alter table public.sd_external_folders enable row level security;
alter table public.sd_external_files enable row level security;
alter table public.sd_external_assessments enable row level security;
revoke all on public.sd_external_folders,public.sd_external_files,public.sd_external_assessments from anon,public;
grant select,insert,update on public.sd_external_folders,public.sd_external_files,public.sd_external_assessments to authenticated;
create policy sd_ext_folders_read on public.sd_external_folders for select to authenticated using(public.sd_can_manage_school(school_id));
create policy sd_ext_folders_insert on public.sd_external_folders for insert to authenticated with check(public.sd_can_manage_school(school_id) and created_by=(select auth.uid()));
create policy sd_ext_folders_update on public.sd_external_folders for update to authenticated using(public.sd_can_manage_school(school_id)) with check(public.sd_can_manage_school(school_id));
create policy sd_ext_files_read on public.sd_external_files for select to authenticated using(public.sd_can_manage_school(school_id));
create policy sd_ext_files_insert on public.sd_external_files for insert to authenticated with check(public.sd_can_manage_school(school_id));
create policy sd_ext_files_update on public.sd_external_files for update to authenticated using(public.sd_can_manage_school(school_id)) with check(public.sd_can_manage_school(school_id));
create policy sd_ext_assess_read on public.sd_external_assessments for select to authenticated using(public.sd_can_manage_school(school_id));
create policy sd_ext_assess_insert on public.sd_external_assessments for insert to authenticated with check(public.sd_can_manage_school(school_id));
create policy sd_ext_assess_update on public.sd_external_assessments for update to authenticated using(public.sd_can_manage_school(school_id)) with check(public.sd_can_manage_school(school_id));
insert into storage.buckets(id,name,public,file_size_limit) values('sd-external-evidence','sd-external-evidence',false,52428800);
create policy sd_ext_storage_read on storage.objects for select to authenticated using(bucket_id='sd-external-evidence' and exists(select 1 from public.sd_external_folders f where f.school_id::text=(storage.foldername(objects.name))[1] and f.id::text=(storage.foldername(objects.name))[2] and public.sd_can_manage_school(f.school_id)));
create policy sd_ext_storage_insert on storage.objects for insert to authenticated with check(bucket_id='sd-external-evidence' and exists(select 1 from public.sd_external_folders f where f.school_id::text=(storage.foldername(objects.name))[1] and f.id::text=(storage.foldername(objects.name))[2] and not f.archived and public.sd_can_manage_school(f.school_id)));
