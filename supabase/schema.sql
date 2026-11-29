-- Create a private bucket so files are never publicly readable.
insert into storage.buckets (id, name, public)
values ('private-files', 'private-files', false)
on conflict (id) do update set public = false;

-- Each user can list and download only objects in their own UUID folder.
create policy "Users can view their own files"
on storage.objects for select
to authenticated
using (
  bucket_id = 'private-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

create policy "Users can upload files to their own folder"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'private-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);

create policy "Users can delete their own files"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'private-files'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);
