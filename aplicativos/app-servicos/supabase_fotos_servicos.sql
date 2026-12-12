-- Execute no SQL Editor do projeto Supabase do app-servicos.
-- Imagens públicas da vitrine. A primeira pasta é o UID do dono da loja.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-servicos-fotos', 'app-servicos-fotos', true, 8388608,
        array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Não tornar público um bucket privado que já existisse com esse nome.
do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'app-servicos-fotos' and name = id and public
      and file_size_limit = 8388608
      and allowed_mime_types = array['image/jpeg', 'image/png']
  ) then
    raise exception 'Já existe um bucket com configuração diferente. Nenhuma alteração foi aplicada.';
  end if;
end $$;

drop policy if exists servicos_fotos_inserir on storage.objects;
create policy servicos_fotos_inserir on storage.objects
for insert to authenticated
with check (
  bucket_id = 'app-servicos-fotos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and (storage.foldername(name))[2] in ('lizzy', 'loja')
  and storage.extension(name) in ('jpg', 'png')
);

commit;

select name, public from storage.buckets where id = 'app-servicos-fotos';
