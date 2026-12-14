-- DESTRUCTIVE: run only after you have archived the final selection report
-- and removed these objects from Storage through the Supabase Dashboard/API.
-- This targets only the newest campaign referenced by selection_settings.

begin;

create temporary table _selection_cleanup_campaign on commit drop as
select c.id
from public.photo_campaigns c
join public.selection_settings ss on ss.campaign_id = c.id
order by c.created_at desc
limit 1;

-- Delete selections first because photo_selections has an ON DELETE RESTRICT FK
-- to student_photos. This permanently removes the saved choices for this campaign.
delete from public.photo_selections ps
using _selection_cleanup_campaign target
where ps.campaign_id = target.id;

-- Removes photo metadata only. Storage objects must be removed separately
-- through Storage UI/API; deleting storage.objects rows with SQL is unsafe.
delete from public.student_photos sp
using _selection_cleanup_campaign target
where sp.campaign_id = target.id;

commit;
