# Inbox: pay schedules that come in by hand

These agencies block automated downloads (robots.txt, a firewall or a bot block), so their pay schedules come in by hand.
Open each link in your browser, save the PDF without renaming it, and put it in the folder named on that line (create the folder if needed).
Then run `npx tsx ingest/gov/run.ts <folder name>`. Everything in this folder except this README is gitignored.

- **City of Ventura** -> `data/public/inbox/city-of-ventura/`: Salary Schedule (PDF): https://www.cityofventura.ca.gov/DocumentCenter/View/39604
- **City of Oxnard** -> `data/public/inbox/city-of-oxnard/`: Classification and Salary Listing FY 26-27: https://www.oxnard.gov/wp-content/uploads/new-classification-and-salary-listing-fy-26-27-final-5.29.26.pdf ; Resolution No. 16,067: https://www.oxnard.gov/wp-content/uploads/pdfs/departments/city-clerk/resolutions/resolution-16067-06162026.pdf
- **City of Camarillo** -> `data/public/inbox/city-of-camarillo/`: 26-27 Compensation and Salary Ranges: https://cms7files.revize.com/camarilloca/26-27%20Compensation%20and%20Salary%20Ranges.pdf
- **City of Thousand Oaks** -> `data/public/inbox/city-of-thousand-oaks/`: 2026-2027 TOCEA Salary Schedule & Grade_Step 7-4-26: https://toaks.gov/corecode/storage/uber_resource/uploaded_pdfs/2026-2027%20TOCEA%20Salary%20Schedule%20%26%20Grade_Step%207-4-26_1784678608.pdf ; 2026-2027 TOMA Salary Schedule 7-4-26: https://toaks.gov/corecode/storage/uber_resource/uploaded_pdfs/2026-2027%20TOMA%20Salary%20Schedule%207-4-26_1784678571.pdf ; 2026-2027 SMA Salary Schedule 7-4-26: https://toaks.gov/corecode/storage/uber_resource/uploaded_pdfs/2026-2027%20SMA%20Salary%20Schedule%207-4-26_1784678533.pdf ; 2025-2026 EX Salary Schedule: https://toaks.gov/corecode/storage/uber_resource/uploaded_pdfs/2025-2026%20EX%20Salary%20Schedule-Temp%20Range%5B67%5D_1785874882.pdf
- **City of Simi Valley** -> `data/public/inbox/city-of-simi-valley/`: records request. Its website refuses automated access, so ask HR for the current salary schedule (PDF or Excel) under the Public Records Act and save the file here when it arrives.

If a link has moved, start from the agency's pay schedule page:

- City of Ventura: https://www.cityofventura.ca.gov/941/Job-Descriptions-Salary-Schedule
- City of Oxnard: https://www.oxnard.gov/human-resources/salary-schedules
- City of Camarillo: https://www.cityofcamarillo.org/departments/human_resources/index.php
- City of Thousand Oaks: https://www.toaks.gov/salary
- City of Simi Valley: https://simivalley.org/departments/city-manager-s-office/human-resources/employment
