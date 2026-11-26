create table public.notifications (
    id bigint primary key generated always as identity,
    title text not null,
    message text not null,
    type text not null,
    is_read boolean default false,
    created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable RLS
alter table public.notifications enable row level security;

-- Policies for public.notifications
create policy "Anyone authenticated can view notifications" 
on public.notifications for select 
using (auth.role() = 'authenticated');

create policy "Anyone authenticated can insert notifications" 
on public.notifications for insert 
with check (auth.role() = 'authenticated');

create policy "Anyone authenticated can update notifications" 
on public.notifications for update 
using (auth.role() = 'authenticated');

create policy "Anyone authenticated can delete notifications" 
on public.notifications for delete 
using (auth.role() = 'authenticated');


