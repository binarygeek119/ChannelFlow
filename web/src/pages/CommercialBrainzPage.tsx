import { Box, Typography, Paper } from '@mui/material';

export default function CommercialBrainzPage() {
  return (
    <Box>
      <Typography variant="h4" sx={{ mb: 1 }}>CommercialBrainz</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        CommercialBrainz features are coming soon.
      </Typography>
      <Paper sx={{ p: 2, maxWidth: 760 }}>
        <Typography variant="body1">
          Configure CommercialBrainz connection settings in <strong>Settings &gt; CommercialBrainz</strong>.
        </Typography>
      </Paper>
    </Box>
  );
}
