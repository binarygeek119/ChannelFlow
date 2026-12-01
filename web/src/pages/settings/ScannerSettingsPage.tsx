import { NumericFormControllerText } from '@/components/util/TypedController.tsx';
import {
  getApiSettingsMediaSourceOptions,
  putApiSettingsMediaSourceMutation,
} from '@/generated/@tanstack/react-query.gen.ts';
import { useBackendUrl } from '@/store/settings/selectors';
import { Trans, useLingui } from '@lingui/react/macro';
import { Box, Button, Checkbox, FormControlLabel, Stack, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import type { GlobalMediaSourceSettings } from '@tunarr/types/schemas';
import { useSnackbar } from 'notistack';
import { useCallback, useState } from 'react';
import { useForm } from 'react-hook-form';

export const ScannerSettingsPage = () => {
  const { t } = useLingui();
  const backendUrl = useBackendUrl();
  const qc = useQueryClient();
  const { data: mediaSourceSettings } = useSuspenseQuery(
    getApiSettingsMediaSourceOptions(),
  );

  const settingsForm = useForm<GlobalMediaSourceSettings>({
    defaultValues: mediaSourceSettings,
  });

  const snackbar = useSnackbar();
  const [mediaScannerEnabled, setMediaScannerEnabled] = useState<boolean | null>(null);

  const mediaScannerQuery = useQuery({
    queryKey: ['media-scanner-settings', backendUrl],
    queryFn: async () => {
      const res = await fetch(`${backendUrl}/api/media-scanner`);
      if (!res.ok) throw new Error('Failed to load media scanner settings');
      return (await res.json()) as { enabled: boolean };
    },
  });

  const saveMediaScanner = useMutation({
    mutationFn: async (enabled: boolean) => {
      const res = await fetch(`${backendUrl}/api/media-scanner`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) throw new Error(await res.text());
      return (await res.json()) as { enabled: boolean };
    },
    onSuccess: (data) => {
      setMediaScannerEnabled(data.enabled);
      void qc.invalidateQueries({ queryKey: ['media-scanner-settings'] });
      snackbar.enqueueSnackbar({ variant: 'success', message: t`Media scanner settings saved.` });
    },
    onError: () => {
      snackbar.enqueueSnackbar({ variant: 'error', message: t`Failed to save media scanner settings.` });
    },
  });

  const updateMediaSourceSettingsMut = useMutation({
    ...putApiSettingsMediaSourceMutation(),
    onSuccess: (returned) => {
      settingsForm.reset(returned);
      snackbar.enqueueSnackbar({
        variant: 'success',
        message: t`Successfully updated Media Source settings.`,
      });
    },
    onError: (err) => {
      console.error(err);
      snackbar.enqueueSnackbar({
        variant: 'error',
        message: t`Failed to update Media Source settings. Please check server and browser logs for details.`,
      });
    },
  });

  const onSubmit = useCallback(
    (data: GlobalMediaSourceSettings) => {
      updateMediaSourceSettingsMut.mutate({
        body: data,
      });
    },
    [updateMediaSourceSettingsMut],
  );

  const onError = useCallback(() => {
    snackbar.enqueueSnackbar({
      variant: 'error',
      message: t`There was an error submitting the request to update Media Source settings. Please check the form and try again`,
    });
  }, [snackbar, t]);

  const enabled = mediaScannerEnabled ?? mediaScannerQuery.data?.enabled ?? false;

  return (
    <Stack gap={4}>
      <Box
        component="form"
        onSubmit={settingsForm.handleSubmit(onSubmit, onError)}
      >
        <Stack gap={2}>
          <NumericFormControllerText
            control={settingsForm.control}
            name="rescanIntervalHours"
            prettyFieldName={t`Rescan Interval (hours)`}
            TextFieldProps={{
              label: t`Rescan Interval (hours)`,
              helperText: t`How frequently libraries should be scanned (starting from midnight).`,
            }}
          />
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button
              type="submit"
              variant="contained"
              disabled={!settingsForm.formState.isDirty}
            >
              <Trans>Save</Trans>
            </Button>
          </Box>
        </Stack>
      </Box>

      <Box>
        <Typography variant="h6" sx={{ mb: 1 }}>
          <Trans>Media Scanner</Trans>
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          <Trans>
            When enabled, ChannelFlow scans video files with ffmpeg cropdetect (sampling frames) to detect
            content aspect ratio and stores the result in the database.
          </Trans>
        </Typography>
        <Stack gap={2}>
          <FormControlLabel
            control={
              <Checkbox
                checked={enabled}
                onChange={(e) => setMediaScannerEnabled(e.target.checked)}
              />
            }
            label={t`Enable media scanner cropdetect`}
          />
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button
              variant="contained"
              disabled={saveMediaScanner.isPending || mediaScannerQuery.isLoading}
              onClick={() => saveMediaScanner.mutate(enabled)}
            >
              <Trans>Save</Trans>
            </Button>
          </Box>
        </Stack>
      </Box>
    </Stack>
  );
};
