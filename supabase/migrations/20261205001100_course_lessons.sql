-- Lesson text for the four approved courses, so drivers read each lesson in the app.
-- Only rules the app enforces or the office manual states. Office staff can change these later.

update public.courses set lessons = $j$[
  {"title":"Why every tap matters","body":"Each tap in the app is how the office and parents know where a child is. Tap a child on when they get in and off when they get out, at the moment it happens, not later."},
  {"title":"Checking on at school","body":"In the afternoon, tap each child on as they board at school. If a child doesn't come out, mark them as not here. The office sees it right away and follows up with the family."},
  {"title":"Checking off at a stop","body":"At each stop, tap the child off and choose the approved adult who received them. The app won't let you check a child off without saying who took them, unless the office has OK'd drop-off without an adult for that child."},
  {"title":"When a child isn't there","body":"If a child isn't at pickup, mark them as not here instead of waiting past the wait time. The office decides what happens next and tells the family."},
  {"title":"The empty-van walk","body":"After the last stop, walk the van from front to back. Check every row and under every seat. The route can't close until every row is checked, because small children fall asleep and slide down out of sight."}
]$j$::jsonb where slug = 'check-on-off';

update public.courses set lessons = $j$[
  {"title":"Who's on the list","body":"Each child has a list of approved adults, with photos, that parents keep up to date. Only someone on that list may receive the child."},
  {"title":"Asking for ID","body":"If you don't recognize the adult, compare them with the photo in the app and ask for ID. If you're not sure, keep the child on the van and contact the office."},
  {"title":"Waiting at the stop","body":"The app shows a wait timer when you arrive. Wait for the full time the office has set before you treat it as no one being home."},
  {"title":"Children the office OK'd to go home alone","body":"Some children may be dropped off without an adult. Only the office can turn this on, and the app shows it on the child. For every other child an approved adult must receive them."},
  {"title":"Nobody's there: alert the office","body":"If no approved adult comes, tap “No approved adult” and keep the child on the van. Drivers don't call families. The office calls the parent and approved adults and tells you where to bring the child."}
]$j$::jsonb where slug = 'home-drop-off';

update public.courses set lessons = $j$[
  {"title":"Reading a medical note","body":"Parents add medical notes, such as allergies or conditions, to their child's profile. Read the notes for your riders before each run. They show on the child in the app."},
  {"title":"Signs a child needs help now","body":"Trouble breathing, a swollen face or lips, fainting, a seizure or a serious injury all mean the child needs help now."},
  {"title":"When to call 911","body":"If a child needs help now, pull over where it's safe and call 911. Follow what the dispatcher tells you. You are not expected to give medical treatment."},
  {"title":"Telling the office","body":"Once 911 is called, tell the office. They call the family. Then file a report from the app when everyone is safe."},
  {"title":"After an emergency","body":"Stay with the children until help arrives or the office tells you what to do next. Don't drive on until it's safe and the office knows."}
]$j$::jsonb where slug = 'medical-911';

update public.courses set lessons = $j$[
  {"title":"Breakdowns","body":"Pull over somewhere safe, turn on the hazard lights and keep the children inside the van. Then call the office."},
  {"title":"Crashes and near misses","body":"Check that everyone is safe. If anyone is hurt, call 911 first. Then tell the office and file a report from the app."},
  {"title":"Behavior on the van","body":"If children fight or someone is unsafe, pull over where it's safe before you deal with it. Then report it from the app so the office can talk to the families."},
  {"title":"Reporting in four taps","body":"Tap Report in the app: choose what happened, who was involved and whether everyone is safe, add a short note and a photo if it helps, then send. The office gets it right away."},
  {"title":"What the office does next","body":"The office reads the report, calls you if they need more and decides who to tell. Parents aren't told automatically."}
]$j$::jsonb where slug = 'emergencies';
