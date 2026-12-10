-- Use the same authenticated scheduler and Vault token as the email worker.
do $$
declare worker_command text;
begin
  select replace(command,'/send-notification-emails','/creator-notification-pilot')
    into worker_command from cron.job
    where jobname='dotfluence-notification-email'
      and position('/send-notification-emails' in command)>0
      and position('dotfluence_notification_worker' in command)>0;
  if worker_command is null then raise exception 'Configure the notification email scheduler first'; end if;
  perform cron.schedule('dotfluence-creator-notification-pilot','* * * * *',worker_command);
end $$;
